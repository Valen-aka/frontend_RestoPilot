import { AgentAvatar } from '../agent-avatar/agent-avatar';
import { WorkspaceContext } from '../workspace-shell/workspace-context.service';
import { ChatPanel } from '../chat-panel/chat-panel';
import { ChatMessage, ChatReply } from '../chat-panel/chat-message.model';
import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CatalogoService } from '../../core/services/catalogo.service';
import { AssistantClientService } from '../../core/services/assistant-client.service';
import { clientChatErrorMessage } from '../../core/models/assistant-client-error';
import { RestauranteResponse } from '../../core/models/catalogo-api.model';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { catchError, filter, map, Observable, Subscription, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { activeClientSession, activeOperationSession, API_SESSION } from '../../core/auth/api-session';

interface ChatSummary { id: string; titulo: string; actualizadoEn: string; }
interface ChatTurn { conversacionId: string; respuesta: ChatReply; confirmacion?: string | null; resumenConfirmacion?: string | null; restauranteId?: number | null; }
interface SavedChat {
  resumen: ChatSummary;
  mensajes: { usuario: string | null; asistente: ChatReply | null }[];
  confirmacion?: string | null;
  resumenConfirmacion?: string | null;
  restauranteId?: number | null;
}

const CHAT_TIMEOUT_MS = 60_000;
const reportMonthFormat = new Intl.DateTimeFormat('es-PE', {
  month: 'long', year: 'numeric', timeZone: 'America/Lima',
});

@Component({
  selector: 'rp-assistant-chat',
  imports: [AgentAvatar, MatButtonModule, MatFormFieldModule, MatSelectModule, MatInputModule, ReactiveFormsModule, ChatPanel, RouterLink],
  templateUrl: './assistant-chat.html',
  styleUrl: './assistant-chat.css',
})
export class AssistantChat {
  sendDeliveryAddress(address: string, district: string): void {
    const direction = address.trim();
    if (direction && district) this.send('Dirección ' + direction + ', distrito ' + district);
  }

  comparisonDifferences(first: Record<string, number>, second: Record<string, number>): { name: string; delta: number }[] {
    return Array.from(new Set([...Object.keys(first), ...Object.keys(second)])).sort()
      .map(name => ({ name, delta: (first[name] ?? 0) - (second[name] ?? 0) }))
      .filter(item => item.delta !== 0);
  }

  paymentMethods(amounts: Record<string, number> | null): [string, number][] {
    return Object.entries(amounts ?? {});
  }

  readonly orderMoney = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
  private readonly historyDate = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' });
  readonly workspace = inject(WorkspaceContext);
  readonly administrativeRestaurant = computed(() => {
    const restaurant = this.workspace.restaurant();
    return activeOperationSession(this.session()) && restaurant?.id === this.session()?.restauranteId
      ? restaurant : null;
  });
  private readonly http = inject(HttpClient);
  private readonly clientApi = inject(AssistantClientService);
  private readonly catalog = inject(CatalogoService);
  private readonly router = inject(Router);
  private readonly session = inject(API_SESSION);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = toSignal(this.router.events.pipe(
    filter((event): event is NavigationEnd => event instanceof NavigationEnd),
    map(event => event.urlAfterRedirects),
  ), { initialValue: this.router.url });
  private request?: Subscription;
  private contextVersion = 0;
  private restoringRestaurant = false;
  private readonly audioReset = signal(0);

  readonly embedded = input(false);
  private readonly reportPage = computed(() => this.route().split(/[?#]/, 1)[0] === '/operacion/asistente');
  private readonly clientAssistantPage = computed(() => this.route().split(/[?#]/, 1)[0] === '/cliente/asistente');
  readonly reportSuggestions = computed(() => {
    if (!this.embedded() && !this.open()) return [];
    const period = reportMonthFormat.format(new Date());
    return [
      `¿Qué platos se vendieron más en ${period}?`,
      `¿Cuáles fueron los pagos de ${period}?`,
      `¿Cuál fue el volumen de atención en ${period}?`,
      `¿Cuáles fueron las horas de mayor demanda en ${period}?`,
    ];
  });
  readonly reportUrl = computed(() => this.route().startsWith('/dueno') ? '/dueno/reportes' : '/operacion/reportes');

  private restaurantRequest?: Subscription;
  readonly client = computed(() => /^\/cliente(\/|[?#]|$)/.test(this.route()) && activeClientSession(this.session()));
  readonly available = computed(() => {
    if (!environment.assistantApiUrl) return false;
    if (this.embedded()) return this.client() || activeOperationSession(this.session());
    if (this.reportPage() || this.clientAssistantPage()) return false;
    return this.client() || /^\/(dueno|operacion)(\/|[?#]|$)/.test(this.route()) && activeOperationSession(this.session());
  });
  readonly restaurants = signal<readonly RestauranteResponse[]>([]);
  readonly restaurant = new FormControl<number | null>(null);
  private readonly selectedRestaurantId = toSignal(this.restaurant.valueChanges, { initialValue: null });
  readonly selectedRestaurant = computed(() => this.restaurants().find(local => local.id === this.selectedRestaurantId()) ?? null);
  readonly restaurantState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly choosingRestaurant = signal(false);
  readonly restaurantSearch = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.restaurantSearch.valueChanges, { initialValue: '' });
  readonly matchingRestaurants = computed(() => {
    const query = this.normalize(this.search());
    return this.restaurants().filter(local => this.normalize(local.nombre).includes(query));
  });
  private pendingQuestion = '';
  private lastAdminTopic = '';
  readonly periodYears = [2026] as const;
  readonly periodMonths = [
    { value: 1, short: 'Ene', name: 'Enero' },
    { value: 2, short: 'Feb', name: 'Febrero' },
    { value: 3, short: 'Mar', name: 'Marzo' },
    { value: 4, short: 'Abr', name: 'Abril' },
    { value: 5, short: 'May', name: 'Mayo' },
    { value: 6, short: 'Jun', name: 'Junio' },
    { value: 7, short: 'Jul', name: 'Julio' },
    { value: 8, short: 'Ago', name: 'Agosto' },
    { value: 9, short: 'Set', name: 'Setiembre' },
    { value: 10, short: 'Oct', name: 'Octubre' },
    { value: 11, short: 'Nov', name: 'Noviembre' },
    { value: 12, short: 'Dic', name: 'Diciembre' },
  ] as const;
  readonly periodBound = signal<'from' | 'to' | null>(null);
  readonly pickerStep = signal<'year' | 'month' | 'day'>('year');
  readonly pickerYear = signal<number>(2026);
  readonly pickerMonth = signal<number | null>(null);
  readonly periodFrom = signal<string | null>(null);
  readonly periodTo = signal<string | null>(null);
  readonly pickerMonthName = computed(() =>
    this.periodMonths.find(m => m.value === this.pickerMonth())?.name ?? '');
  readonly pickerDays = computed(() => {
    const month = this.pickerMonth();
    if (!month) return [] as readonly number[];
    const count = new Date(this.pickerYear(), month, 0).getDate();
    return Array.from({ length: count }, (_, i) => i + 1);
  });
  readonly periodRangeInvalid = computed(() => {
    const from = this.periodFrom();
    const to = this.periodTo();
    return Boolean(from && to && to < from);
  });

  needsPeriodClarification(reply: ChatReply): boolean {
    if (this.client() || reply.estado !== 'CLARIFICATION_REQUIRED') return false;
    const text = this.normalize(reply.mensaje ?? '');
    if (/comparar|dos rangos|bloque|tramo|horas como/.test(text)) return false;
    return /mes con su ano|fecha de inicio y fin|indica un mes|indica.*periodo/.test(text);
  }

  openPeriodBound(bound: 'from' | 'to'): void {
    if (this.periodBound() === bound) {
      this.periodBound.set(null);
      return;
    }
    this.periodBound.set(bound);
    this.pickerStep.set('year');
    this.pickerYear.set(2026);
    this.pickerMonth.set(null);
  }

  selectPickerYear(year: number): void {
    this.pickerYear.set(year);
    this.pickerMonth.set(null);
    this.pickerStep.set('month');
  }

  selectPickerMonth(month: number): void {
    if (this.isPickerMonthDisabled(month)) return;
    this.pickerMonth.set(month);
    this.pickerStep.set('day');
  }

  selectPickerDay(day: number): void {
    const bound = this.periodBound();
    const month = this.pickerMonth();
    if (!bound || !month || this.isPickerDayDisabled(day)) return;
    const iso = `${this.pickerYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (bound === 'from') {
      this.periodFrom.set(iso);
      const currentTo = this.periodTo();
      if (currentTo && iso > currentTo) this.periodTo.set(null);
    } else {
      this.periodTo.set(iso);
    }
    this.periodBound.set(null);
  }

  isPickerMonthDisabled(month: number): boolean {
    if (this.periodBound() !== 'to') return false;
    const from = this.periodFrom();
    if (!from) return false;
    const [fromYear, fromMonth] = from.split('-').map(Number);
    return this.pickerYear() < fromYear || (this.pickerYear() === fromYear && month < fromMonth);
  }

  isPickerDayDisabled(day: number): boolean {
    if (this.periodBound() !== 'to') return false;
    const from = this.periodFrom();
    const month = this.pickerMonth();
    if (!from || !month) return false;
    const iso = `${this.pickerYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return iso < from;
  }

  isPickerYearSelected(year: number): boolean {
    const current = this.activeBoundIso();
    return Boolean(current && Number(current.slice(0, 4)) === year);
  }

  isPickerMonthSelected(month: number): boolean {
    const current = this.activeBoundIso();
    return Boolean(
      current &&
      Number(current.slice(0, 4)) === this.pickerYear() &&
      Number(current.slice(5, 7)) === month
    );
  }

  isPickerDaySelected(day: number): boolean {
    const current = this.activeBoundIso();
    const month = this.pickerMonth();
    if (!current || !month) return false;
    const iso = `${this.pickerYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return current === iso;
  }

  private activeBoundIso(): string | null {
    const bound = this.periodBound();
    return bound === 'from' ? this.periodFrom() : bound === 'to' ? this.periodTo() : null;
  }

  private latestAdminQuestion(): string {
    const items = this.messages();
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      const text = 'usuario' in item ? item.usuario.trim() : '';
      if (text && !/del\s+\d{4}-\d{2}-\d{2}\s+al\s+\d{4}-\d{2}-\d{2}/i.test(text)) {
        return text;
      }
    }
    return '';
  }

  clearPeriodSelection(): void {
    this.periodFrom.set(null);
    this.periodTo.set(null);
    this.periodBound.set(null);
    this.pickerStep.set('year');
    this.pickerMonth.set(null);
  }

  confirmPeriodRange(): void {
    const from = this.periodFrom();
    const to = this.periodTo();
    if (!from || !to || this.periodRangeInvalid() || this.busy()) return;
    const topic = (this.lastAdminTopic || this.latestAdminQuestion()).trim();
    const normalized = this.normalize(topic);
    let query: string;
    if (/demanda|pico|hora|personal/.test(normalized)) {
      query = `Horarios de mayor demanda del ${from} al ${to}`;
    } else if (/plato|vendid|producto|ranking|carta|salid|preferencia/.test(normalized)) {
      query = `Platos más vendidos del ${from} al ${to}`;
    } else if (/pago|cobr|metodo|venta|ingreso|factur|recaud/.test(normalized)) {
      query = `Estado de pagos del ${from} al ${to}`;
    } else if (/atencion|reserv|volumen|pedido|cliente|afluencia|operaci/.test(normalized)) {
      query = `Volumen de atención del ${from} al ${to}`;
    } else if (topic) {
      query = `${topic.replace(/[?.!]+$/, '')} del ${from} al ${to}`;
    } else {
      query = `Horarios de mayor demanda del ${from} al ${to}`;
    }
    this.clearPeriodSelection();
    this.send(query);
  }
  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
  chooseRestaurant(id: number): void {
    if (this.busy() || !this.restaurants().some(local => local.id === id)) return;
    const question = this.pendingQuestion;
    this.choosingRestaurant.set(false);
    this.restaurantSearch.reset();
    this.pendingQuestion = '';
    this.lastAdminTopic = '';
    this.clearPeriodSelection();
    const local = this.restaurants().find(item => item.id === id);
    if (local && this.chatId() && this.history() !== null && !question) {
      this.send('Escoge ' + local.nombre);
      return;
    }
    this.restaurant.setValue(id);
    this.append({ asistente: { estado: 'ANSWER', mensaje: 'Ahora consultamos ' + this.selectedRestaurant()!.nombre + '.' } });
    if (question) this.send(question);
  }
  useAccount(): void {
    if (this.busy()) return;
    this.restaurant.setValue(null);
    this.pendingQuestion = '';
    this.lastAdminTopic = '';
    this.clearPeriodSelection();
    this.restaurantSearch.reset();
    this.choosingRestaurant.set(false);
  }
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly selectedKitchenOrders = signal<readonly number[]>([]);
  readonly selectedDishes = signal<readonly number[]>([]);

  toggleDish(id: number): void {
    this.selectedDishes.update(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  }

  prepareSelectedDishes(available: boolean): void {
    const ids = this.selectedDishes();
    if (ids.length) this.send((available ? 'Reactiva platos ' : 'Pausa platos ') + ids.map(id => '#' + id).join(', '));
  }

  toggleKitchenOrder(id: number): void {
    this.selectedKitchenOrders.update(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  }

  prepareSelectedOrders(): void {
    const ids = this.selectedKitchenOrders();
    if (ids.length) this.send('Marca los pedidos ' + ids.map(id => '#' + id).join(', ') + ' como listos');
  }

  readonly error = signal('');
  readonly messages = signal<ChatMessage[]>([]);
  private readonly administrativeChatKey = computed(() => {
    const user = this.session();
    const restaurant = this.administrativeRestaurant();
    return this.client() || !user || !restaurant ? null
      : 'restopilot.assistant.active.' + JSON.stringify([user.subject, user.role, restaurant.id]);
  });
  readonly chatId = signal<string | null>(null);
  readonly confirmation = signal<string | null>(null);
  readonly confirmationSummary = signal<string | null>(null);
  readonly orderCancellationPending = computed(() =>
    this.client() && /^Cancelar pedido #[1-9]\d*\b/i.test(this.confirmationSummary() ?? ''));
  readonly history = signal<ChatSummary[] | null>(null);
  readonly historyOpen = signal(false);
  readonly deletePending = signal<string | null>(null);
  readonly audioContext = computed(() =>
    this.route() + '|' + (this.client() ? null : this.administrativeRestaurant()?.id)
      + '|' + this.audioReset());
  readonly draft = new FormControl('', { nonNullable: true });
  constructor() {
    this.restaurant.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.restoringRestaurant) return;
      this.audioReset.update(version => version + 1);
      this.contextVersion++;
      this.request?.unsubscribe();
      this.busy.set(false);
      this.error.set('');
    });
    effect(onCleanup => {
      this.session();
      this.client();
      onCleanup(() => {
        this.clearConversation();
        this.history.set(null);
        this.restaurantRequest?.unsubscribe();
        this.restaurants.set([]);
        this.restaurant.reset(null, { emitEvent: true });
        this.restaurantState.set('idle');
        this.messages.set([]);
        this.draft.reset();
        this.error.set('');
        this.busy.set(false);
        this.open.set(false);
      });
    });
    effect(onCleanup => {
      const user = this.session();
      const restaurant = this.client() ? null : this.administrativeRestaurant()?.id;
      if (!this.open() && !this.embedded() || !user || !environment.assistantApiUrl ||
          (!this.client() && !restaurant)) return;
      untracked(() => {
        if (this.chatId() || this.busy()) return;
        const remembered = this.rememberedAdministrativeChat();
        if (remembered) this.openSavedChat(remembered);
      });
      const load = this.http.get<ChatSummary[]>(this.historyUrl(), this.historyOptions()).subscribe({
        next: records => {
          if (!Array.isArray(records)) return;
          this.history.update(current => [
            ...(current ?? []).filter(record => !records.some(saved => saved.id === record.id)),
            ...records,
          ]);
        },
        error: (failure: HttpErrorResponse) => {
          if (failure.status === 404 || (failure.status === 503 && failure.error?.codigo === 'CONVERSACION')) {
            this.history.set(null);
          } else if (this.chatId() && !this.busy()) {
            this.historyFailure(failure);
          }
        },
      });
      onCleanup(() => load.unsubscribe());
    });
    effect(() => {
      if (!this.available()) this.close(false);
      else if (this.client() && this.route().split(/[?#]/)[0] === '/cliente/asistente') this.open.set(true);
    });
    effect(() => {
      if (this.client() && this.open() && this.restaurantState() === 'idle') {
        untracked(() => this.loadRestaurants());
      }
    });
  }

  loadRestaurants(): void {
    if (!this.client() || this.restaurantState() === 'loading') return;
    this.restaurantState.set('loading');
    const user = this.session();
    this.restaurantRequest = this.catalog.restaurantes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: restaurants => {
        if (this.session() !== user || !this.client()) return;
        this.restaurants.set(restaurants.filter(restaurant => restaurant.activo));
        if (!this.restaurants().some(local => local.id === this.restaurant.value)) this.restaurant.reset();
        this.restaurantState.set('ready');
      },
      error: () => { if (this.session() === user && this.client()) this.restaurantState.set('error'); },
    });
  }

  show(): void {
    this.open.set(true);
    this.browser?.requestAnimationFrame(() => this.host.nativeElement.querySelector('textarea')?.focus());
  }

  onOrderLinkClick(event: MouseEvent): void {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      this.close(false);
    }
  }

  onReportLinkClick(event: MouseEvent): void {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      this.close(false);
    }
  }

  close(restoreFocus = true): void {
    this.open.set(false);
    if (restoreFocus) {
      this.browser?.requestAnimationFrame(() =>
        this.host.nativeElement.querySelector<HTMLButtonElement>('.launcher')?.focus());
    }
  }

  send(mensaje: string): void {
    mensaje = mensaje.trim();
    const user = this.session();
    if (this.busy()) return;
    if (!this.available() || (!user || (this.client() ? !activeClientSession(user) : !activeOperationSession(user))) ||
        !mensaje || mensaje.length > 2000) {
      if (!this.draft.value) this.draft.setValue(mensaje);
      this.error.set('Revisa tu sesión y el mensaje antes de enviar.');
      return;
    }
    const confirmationText = this.normalize(mensaje).replace(/[¡!¿?.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (this.confirmation() && (/^(si )?(confirmo|confirmar|confirma)$/.test(confirmationText)
        || (this.orderCancellationPending()
          && /^(?:(?:si )?confirmo la cancelacion|si (?:cancelalo|cancela (?:el |mi )?pedido))$/.test(confirmationText)))) {
      this.resolveConfirmation(true);
      return;
    }
    if (this.history() === null && this.client() && this.choosingRestaurant()) {
      const name = this.normalize(mensaje).replace(/^(elige|selecciona|cambia a|quiero)\s+/, '');
      const exact = this.restaurants().filter(local => this.normalize(local.nombre) === name);
      const matches = exact.length ? exact : name.length >= 3
        ? this.restaurants().filter(local => this.normalize(local.nombre).includes(name)) : [];
      if (matches.length === 1) { this.chooseRestaurant(matches[0].id); return; }
      if (/restaurante|cambiar|elegir|seleccionar/.test(name)) {
        this.restaurantSearch.setValue('');
      } else if (!/pedido|reserva|cancel|backend|servidor|clave|contrasena/.test(name)) {
        this.restaurantSearch.setValue(mensaje);
        return;
      }
    }
    if (this.history() === null && this.client() && /^(cambiar|elegir|seleccionar) (el )?restaurante[.!?]*$/i.test(mensaje)) {
      this.choosingRestaurant.set(true);
      this.pendingQuestion = '';
      return;
    }
    if (!this.client() && !this.administrativeRestaurant()) {
      this.error.set('Espera a que cargue tu restaurante o reintenta la consulta del local.');
      return;
    }
    const isClient = this.client();
    const restaurantId = isClient ? this.selectedRestaurant()?.id ?? null : this.administrativeRestaurant()!.id;
    const version = this.contextVersion;
    if (!isClient && !/\bdel\s+\d{4}-\d{2}-\d{2}\s+al\s+\d{4}-\d{2}-\d{2}$/i.test(mensaje)) {
      this.lastAdminTopic = mensaje;
    }
    this.clearPeriodSelection();
    this.selectedKitchenOrders.set([]);
    this.selectedDishes.set([]);
    this.error.set('');
    this.busy.set(true);
    this.append({ usuario: mensaje });
    const hasHistory = !isClient || this.history() !== null;
    const conversationId = this.chatId();
    const options = { headers: { Authorization: 'Bearer ' + user.accessToken }, timeout: CHAT_TIMEOUT_MS };
    const body = { mensaje, restauranteId: restaurantId, ...(conversationId ? { conversacionId: conversationId } : {}) };
    const sendAdministrativeTurn = () => this.http.post<ChatTurn>(this.historyUrl('/mensajes'), body, options);
    let turn: ChatTurn | undefined;
    const response: Observable<ChatReply> = !hasHistory
      ? this.clientApi.send({ mensaje, restauranteId: restaurantId })
      : (isClient
          ? this.http.post<ChatTurn>(this.historyUrl('/mensajes'), { mensaje, restauranteId: restaurantId }, {
              ...options, params: conversationId ? { conversacionId: conversationId } : {},
            })
          : sendAdministrativeTurn().pipe(catchError((failure: unknown) => {
              if (failure instanceof HttpErrorResponse && failure.status === 400 &&
                  failure.error?.codigo === 'CONVERSACION' &&
                  typeof failure.error?.mensaje === 'string' &&
                  /no coincide entre el cuerpo y la consulta/i.test(failure.error.mensaje)) {
                return sendAdministrativeTurn();
              }
              return throwError(() => failure);
            })))
        .pipe(map(result => { turn = result; return result.respuesta; }));
    this.request = response.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: reply => {
        if (this.session() !== user || version !== this.contextVersion || this.client() !== isClient) return;
        this.busy.set(false);
        if (turn) {
          if (isClient && turn.restauranteId != null) this.restoreRestaurant(turn.restauranteId);
          const existing = this.chatId();
          if (!existing) {
            this.chatId.set(turn.conversacionId);
            this.rememberAdministrativeChat(turn.conversacionId);
            this.history.update(history => [
              { id: turn!.conversacionId, titulo: Array.from(mensaje).slice(0, 75).join(''), actualizadoEn: new Date().toISOString() },
              ...(history ?? []),
            ]);
          }
          this.history.update(history => {
            const record = history?.find(item => item.id === turn?.conversacionId);
            return record ? [{ ...record, actualizadoEn: new Date().toISOString() },
              ...(history ?? []).filter(item => item.id !== record.id)] : history;
          });
          this.confirmation.set(turn.confirmacion ?? null);
          this.confirmationSummary.set(turn.resumenConfirmacion ?? null);
        }
        this.append({ asistente: reply });
        if (!hasHistory && isClient && reply.estado === 'CLARIFICATION_REQUIRED' &&
            /selecciona|elige/i.test(reply.mensaje) && /restaurante/i.test(reply.mensaje)) {
          this.pendingQuestion = mensaje;
          this.restaurantSearch.reset();
          this.choosingRestaurant.set(true);
        }
      },
      error: (failure: unknown) => {
        if (this.session() !== user || version !== this.contextVersion || this.client() !== isClient) return;
        this.busy.set(false);
        if (!environment.production && environment.assistantApiUrl === '/api/ia' &&
            failure instanceof HttpErrorResponse && failure.status === 502 && !failure.error) {
          this.messages.update(messages => messages.slice(0, -1));
          this.draft.setValue(mensaje);
          this.error.set('El frontend local no puede conectar con el backend del asistente. La demo de voz sigue disponible.');
          return;
        }
        if (hasHistory && failure instanceof HttpErrorResponse) {
          if (conversationId && this.invalidConversation(failure)) {
            this.invalidateConversation(conversationId, failure);
          } else {
            this.messages.update(messages => messages.slice(0, -1));
            this.error.set(failure.error?.mensaje ?? clientChatErrorMessage(failure));
          }
          this.draft.setValue(mensaje);
          return;
        }
        this.error.set(clientChatErrorMessage(failure));
      },
    });
  }

  private restoreRestaurant(id: number | null): void {
    if (!this.client() || this.restaurant.value === id) return;
    this.restoringRestaurant = true;
    try {
      this.restaurant.setValue(id);
      this.choosingRestaurant.set(false);
    } finally {
      this.restoringRestaurant = false;
    }
  }

  formatHistoryDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : this.historyDate.format(date);
  }

  private historyUrl(path = ''): string {
    return environment.assistantApiUrl?.replace(/\/+$/, '') + '/conversaciones' + path;
  }

  private historyOptions() {
    const restaurant = this.client() ? null : this.administrativeRestaurant()?.id;
    return {
      headers: { Authorization: 'Bearer ' + this.session()?.accessToken },
      params: restaurant ? { restauranteId: restaurant.toString() } : undefined,
      timeout: CHAT_TIMEOUT_MS,
    };
  }

  private rememberedAdministrativeChat(): string | null {
    const key = this.administrativeChatKey();
    try {
      return key ? this.browser?.sessionStorage.getItem(key) ?? null : null;
    } catch {
      return null;
    }
  }

  private rememberAdministrativeChat(id: string | null): void {
    const key = this.administrativeChatKey();
    if (!key) return;
    try {
      if (id) this.browser?.sessionStorage.setItem(key, id);
      else this.browser?.sessionStorage.removeItem(key);
    } catch {
      // The history list remains available if browser storage is blocked.
    }
  }

  private invalidConversation(failure: HttpErrorResponse): boolean {
    return failure.status === 403 || failure.status === 404;
  }

  private invalidateConversation(id: string, failure: HttpErrorResponse): void {
    this.clearConversation();
    this.rememberAdministrativeChat(null);
    this.history.update(records => records?.filter(record => record.id !== id) ?? null);
    this.error.set((failure.error?.mensaje ?? 'No se pudo abrir esta conversación.') +
      ' Selecciona «Nuevo chat» o envía un mensaje para iniciar otra conversación.');
  }

  openSavedChat(id: string): void {
    if (this.busy()) return;
    this.clearConversation();
    this.draft.reset();
    this.busy.set(true);
    this.request = this.http.get<SavedChat>(this.historyUrl('/' + id), this.historyOptions())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: saved => {
          this.chatId.set(saved.resumen.id);
          this.rememberAdministrativeChat(saved.resumen.id);
          this.restoreRestaurant(saved.restauranteId ?? null);
          this.confirmation.set(saved.confirmacion ?? null);
          this.confirmationSummary.set(saved.resumenConfirmacion ?? null);
          this.messages.set(saved.mensajes.flatMap<ChatMessage>(message =>
            message.asistente ? [{ asistente: message.asistente }] : message.usuario ? [{ usuario: message.usuario }] : []));
          this.busy.set(false);
        },
        error: failure => {
          if (this.invalidConversation(failure)) this.invalidateConversation(id, failure);
          else this.historyFailure(failure);
        },
      });
  }

  deleteSavedChat(id: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.request = this.http.delete(this.historyUrl('/' + id), this.historyOptions())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.history.update(records => records?.filter(record => record.id !== id) ?? null);
          this.deletePending.set(null);
          if (this.chatId() === id) {
            this.rememberAdministrativeChat(null);
            this.clearConversation();
            this.draft.reset();
          }
          this.busy.set(false);
        },
        error: failure => this.historyFailure(failure),
      });
  }

  isLatestReply(reply: ChatReply): boolean {
    const last = this.messages().at(-1);
    return last != null && 'asistente' in last && last.asistente === reply;
  }

  selectReservationTime(date: string, time: string): void {
    this.send('Elijo ' + date + ' ' + time.slice(0, 5));
  }

  editConfirmation(panel: ChatPanel): void {
    panel.setMode('text');
    this.browser?.requestAnimationFrame(() => this.host.nativeElement.querySelector('textarea')?.focus());
  }

  selectSuggestedRestaurant(name: string): void {
    this.choosingRestaurant.set(false);
    this.send('Escoge ' + name);
  }

  resolveConfirmation(confirm: boolean): void {
    const id = this.chatId();
    const confirmation = this.confirmation();
    if (!id || !confirmation || this.busy()) return;
    const orderCancellation = this.orderCancellationPending();
    const url = this.historyUrl('/' + id + '/confirmaciones/' + confirmation);
    this.error.set('');
    this.busy.set(true);
    const action: Observable<ChatReply | null> = confirm
      ? this.http.post<ChatReply>(url, null, this.historyOptions())
      : this.http.delete<null>(url, this.historyOptions());
    this.request = action.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.confirmation.set(null);
        this.confirmationSummary.set(null);
        this.append({ usuario: confirm ? (orderCancellation ? 'Confirmar cancelación' : 'Confirmar') : 'Descartar solicitud' });
        if (result) this.append({ asistente: result });
        else if (confirm) this.error.set(orderCancellation
          ? 'No recibimos la confirmación. Revisa el estado en Mis pedidos.'
          : 'No recibimos el resultado de la confirmación. Revisa el estado de la operación.');
        else this.append({ asistente: { estado: 'ANSWER', mensaje: orderCancellation
          ? 'Descartaste la solicitud. Tu pedido sigue sin cancelarse.' : 'Descartaste la solicitud pendiente.' } });
        this.busy.set(false);
      },
      error: failure => {
        if ([400, 404, 409, 410].includes(failure.status)) {
          this.confirmation.set(null);
          this.confirmationSummary.set(null);
        }
        this.historyFailure(failure);
      },
    });
  }

  private historyFailure(failure: HttpErrorResponse): void {
    this.busy.set(false);
    this.error.set(failure.error?.mensaje ?? failure.error?.detail ?? 'No pudimos completar la operación. Vuelve a intentarlo.');
  }

  resetConversation(): void {
    if (this.busy()) return;
    this.rememberAdministrativeChat(null);
    this.clearConversation();
    this.restoreRestaurant(null);
    this.draft.reset();
  }

  private clearConversation(): void {
    this.selectedKitchenOrders.set([]);
    this.selectedDishes.set([]);
    this.audioReset.update(version => version + 1);
    this.chatId.set(null);
    this.confirmation.set(null);
    this.confirmationSummary.set(null);
    this.historyOpen.set(false);
    this.deletePending.set(null);
    this.pendingQuestion = '';
    this.lastAdminTopic = '';
    this.clearPeriodSelection();
    this.choosingRestaurant.set(false);
    this.restaurantSearch.reset();
    this.contextVersion++;
    this.request?.unsubscribe();
    this.request = undefined;
    this.busy.set(false);
    this.messages.set([]);
    this.error.set('');
  }

  clientQuickActions(reply: ChatReply): readonly { label: string; prompt: string }[] {
    if (!this.client() || reply.estado !== 'CLARIFICATION_REQUIRED') return [];
    if (reply.platos?.length || reply.pedidos?.length || reply.reservas?.length || reply.restaurantes?.length) return [];
    const normalized = this.normalize(reply.mensaje ?? '');
    if (/(selecciona|elige).*restaurante/.test(normalized)) return [];
    if (!/que accion quieres|dime que quieres hacer|puedo consultar|ultimo pedido|ultima reserva|agregar platos|cancelar o reprogramar/.test(normalized)) {
      return [];
    }
    return [
      { label: 'Ver mi último pedido', prompt: 'Quiero ver mi último pedido' },
      { label: 'Ver mi última reserva', prompt: 'Quiero ver mi última reserva' },
      ...(this.selectedRestaurant()
        ? [
            { label: 'Ver la carta', prompt: 'Muéstrame la carta' },
            { label: 'Platos veganos', prompt: 'Dame todas las recomendaciones de platos veganos' },
            { label: 'Horarios de atención', prompt: '¿Cuál es el horario de atención?' },
          ]
        : [{ label: 'Elegir restaurante', prompt: 'Quiero elegir un restaurante' }]),
    ];
  }

  private append(message: ChatMessage): void {
    this.messages.update(messages => [...messages, message]);
  }
}
