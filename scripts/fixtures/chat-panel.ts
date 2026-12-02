// Isolated fixture: fake session and HTTP test backend, never real credentials.
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router, withDisabledInitialNavigation } from '@angular/router';
import { of } from 'rxjs';
import { AssistantChat } from '../../src/app/components/assistant-chat/assistant-chat';
import { API_SESSION } from '../../src/app/core/auth/api-session';
import { CatalogoService } from '../../src/app/core/services/catalogo.service';
import { bootstrapApplication } from '@angular/platform-browser';
import { ChatPanel } from '../../src/app/components/chat-panel/chat-panel';
import { ChatMessage, ChatReply } from '../../src/app/components/chat-panel/chat-message.model';

@Component({ template: '' })
class EmptyRoute {}

@Component({
  selector: 'rp-root',
  imports: [ChatPanel, AssistantChat],
  template: `
    @if (manual) {
      <section aria-label="Prueba manual de voz">
        <h1>Prueba local de voz — Windows y Chrome</h1>
        <p>Abre Voz, inicia la conversación y habla. La respuesta de prueba se reproduce automáticamente.
          Cuando termine, habla de nuevo. Pulsa Terminar conversación para apagar el micrófono.</p>
        <p role="status">Voces disponibles: {{ voices() || 'Esperando voces del navegador…' }}</p>
      </section>
    }
    @if (wrapper) {
      <rp-assistant-chat />
    } @else if (visible()) {
      <rp-chat-panel title="Tu asistente de carta" [messages]="messages()" [busy]="busy()"
        [suggestions]="['Consulta de prueba', 'Otra consulta de prueba']"
        [error]="error()" (messageSent)="send($event)" (closed)="visible.set(false)">
        <p chat-context>Restaurante de prueba</p>
      </rp-chat-panel>
    }
  `,
  styles: `:host > rp-chat-panel { display:block; width:min(912px, calc(100vw - 16px)); height:min(674px, calc(100dvh - 16px)); margin:8px; }`,
})
class ChatPanelFixture {
  readonly wrapper = new URLSearchParams(location.search).has('wrapper');
  readonly manual = new URLSearchParams(location.search).has('manual');
  readonly voices = signal('');
  readonly http = inject(HttpTestingController);
  readonly messages = signal<ChatMessage[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly visible = signal(true);
  readonly sent: string[] = [];
  constructor() {
    if (this.wrapper) void inject(Router).navigateByUrl('/cliente');
    (window as unknown as { chatQA: ChatPanelFixture }).chatQA = this;
    if (this.manual && window.speechSynthesis) {
      const update = () => this.voices.set(window.speechSynthesis.getVoices().map(v => `${v.name} (${v.lang})`).join(', '));
      update();
      window.speechSynthesis.addEventListener('voiceschanged', update);
      inject(DestroyRef).onDestroy(() => window.speechSynthesis.removeEventListener('voiceschanged', update));
    }
  }
  send(text: string): void {
    this.error.set('');
    this.sent.push(text);
    this.messages.update(messages => [...messages, { usuario: text }]);
    this.busy.set(true);
    if (this.manual) this.reply('ANSWER', 'Esta es una respuesta de prueba de RestoPilot. Después de esta respuesta, puedes hablar otra vez.');
  }
  reply(estado: ChatReply['estado'], mensaje: string): void {
    this.busy.set(false);
    this.messages.update(messages => [...messages, { asistente: { estado, mensaje } }]);
  }
  failRequest(): void {
    this.http.expectOne('/api/ia/cliente/chat').flush({}, { status: 503, statusText: 'Unavailable' });
  }
  resolveRequest(): void {
    this.http.expectOne('/api/ia/cliente/chat').flush({ estado: 'ANSWER', mensaje: 'Respuesta de prueba' });
  }
  resolveHistory(enabled: boolean): void {
    const request = this.http.expectOne('/api/ia/conversaciones');
    if (enabled) request.flush([]);
    else request.flush({}, { status: 404, statusText: 'Not Found' });
  }

  offerReservationTime(): void {
    this.http.expectOne('/api/ia/conversaciones/mensajes').flush({
      conversacionId: 'reserva-qa',
      respuesta: {
        estado: 'CLARIFICATION_REQUIRED',
        mensaje: 'Tengo estas horas de inicio. ¿Cuál prefieres?',
        horarios: [{ fecha: '2026-12-02', hora: '20:00:00' }],
      },
    });
  }

  prepareReservation(): void {
    const request = this.http.expectOne('/api/ia/conversaciones/mensajes?conversacionId=reserva-qa');
    if (request.request.body.mensaje !== 'Elijo 2026-12-02 20:00') throw new Error('Horario no seleccionado.');
    request.flush({
      conversacionId: 'reserva-qa', confirmacion: 'confirmar-qa',
      respuesta: { estado: 'ANSWER', mensaje: 'Reserva para cinco a las 20:00.' },
      resumenConfirmacion: 'Reserva para cinco a las 20:00.',
    });
  }

  confirmReservation(): void {
    this.http.expectOne('/api/ia/conversaciones/reserva-qa/confirmaciones/confirmar-qa')
      .flush({ estado: 'ANSWER', mensaje: 'Reserva #184 registrada.' });
  }

  offerTrackedOrders(): void {
    this.http.expectOne('/api/ia/conversaciones/mensajes').flush({
      conversacionId: 'pedidos-qa',
      respuesta: { estado: 'CLARIFICATION_REQUIRED', mensaje: '¿Cuál de tus pedidos quieres revisar?',
        pedidos: [
          { id: 51, restaurante: 'Central', estado: 'LISTO', total: 45, productos: [], cancelable: false },
          { id: 48, restaurante: 'Central', estado: 'PENDIENTE', total: 40, productos: [], cancelable: false },
        ] },
    });
  }

  resolveTrackedOrder(): void {
    const request = this.http.expectOne('/api/ia/conversaciones/mensajes?conversacionId=pedidos-qa');
    if (request.request.body.mensaje !== 'Ver pedido #48') throw new Error('Pedido equivocado.');
    request.flush({
      conversacionId: 'pedidos-qa',
      respuesta: { estado: 'ANSWER', mensaje: 'Tu pedido #48 está pendiente.', pedidoId: 48,
        pedidos: [{ id: 48, restaurante: 'Central', estado: 'PENDIENTE', total: 40,
          productos: [{ nombre: 'Chaufa', cantidad: 2 }], cancelable: true }] },
    });
  }

  verifyRequests(): void { this.http.verify(); }
}

bootstrapApplication(ChatPanelFixture, { providers: [
  provideHttpClient(), provideHttpClientTesting(),
  provideRouter([{ path: 'cliente', component: EmptyRoute }], withDisabledInitialNavigation()),
  { provide: API_SESSION, useValue: signal({ subject: 'qa-only', role: 'CLIENTE', accessToken: 'test-not-a-credential', expiresAt: Date.now() + 3_600_000 }) },
  { provide: CatalogoService, useValue: { restaurantes: () => of([{ id: 1, nombre: 'Restaurante de prueba', activo: true }]) } },
] }).catch(console.error);
