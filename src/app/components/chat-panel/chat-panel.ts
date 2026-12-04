import { paymentReportRows, paymentReportSpeech } from '../../core/models/payment-report-view';
import { AgentAvatar, AgentAvatarState, AgentAvatarVariant } from '../agent-avatar/agent-avatar';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, TemplateRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ChatMessage, ChatReply } from './chat-message.model';
import { SpeechPlayback } from './speech-playback';

interface RecognitionResult extends ArrayLike<{ transcript: string }> {
  isFinal: boolean;
}

interface Dictation {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult?: (event: { results: ArrayLike<RecognitionResult> }) => void;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  start(): void;
  abort(): void;
}

let nextPanelId = 0;

@Component({
  selector: 'rp-chat-panel',
  imports: [AgentAvatar, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, NgTemplateOutlet],
  templateUrl: './chat-panel.html',
  styleUrl: './chat-panel.css',
})
export class ChatPanel {
  readonly paymentRows = paymentReportRows;
  private readonly reportDate = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'UTC' });

  formatReportDate(value: string): string {
    const date = new Date(value + 'T00:00:00Z');
    return Number.isNaN(date.getTime()) ? value : this.reportDate.format(date);
  }

  readonly title = input('Asistente');
  readonly avatarVariant = input<AgentAvatarVariant>('client');
  readonly greeting = input('Hola. ¿En qué puedo ayudarte?');
  readonly welcomeTitle = input('Tu carta, conversada.');
  readonly suggestions = input<readonly string[]>([]);
  readonly messages = input<readonly ChatMessage[]>([]);
  readonly replyActions = input<TemplateRef<{ $implicit: ChatReply }> | null>(null);
  readonly busy = input(false);
  readonly dismissible = input(true);
  readonly sendBlocked = input(false);
  readonly contextKey = input<number | string | null>(null);
  readonly error = input('');
  readonly draft = input(new FormControl('', { nonNullable: true }));
  readonly messageSent = output<string>();
  readonly closed = output<void>();
  readonly resetRequested = output<void>();
  readonly titleId = `chat-title-${++nextPanelId}`;
  readonly helpId = `${this.titleId}-help`;
  readonly mode = signal<'text' | 'voice'>('text');
  readonly voiceActive = signal(false);
  readonly muted = signal(false);
  readonly listening = signal(false);
  private readonly waitingForReply = signal<number | null>(null);
  readonly avatarState = computed<AgentAvatarState>(() => {
    if (this.speaking()) return 'speaking';
    if (this.preparingSpeech() || this.waitingForReply() !== null || this.busy()) return 'thinking';
    if (this.listening()) return 'listening';
    if (this.error() || this.voiceError()) return 'error';
    return 'idle';
  });
  readonly voiceStatus = computed(() => {
    if (this.speaking()) return 'RestoPilot está hablando';
    if (this.preparingSpeech()) return 'Preparando la voz';
    if (this.waitingForReply() !== null || this.busy()) return 'Pensando';
    if (this.muted()) return 'Micrófono silenciado';
    if (this.listening()) return 'Te escucho';
    if (this.voiceActive()) return 'Activando el micrófono';
    return 'Listo para hablar';
  });
  readonly speaking = signal(false);
  readonly preparingSpeech = signal(false);
  readonly voiceError = signal('');
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private playback?: SpeechPlayback;
  private readonly Dictation = (this.browser as (Window & {
    SpeechRecognition?: new () => Dictation;
    webkitSpeechRecognition?: new () => Dictation;
  }) | null)?.SpeechRecognition ?? (this.browser as (Window & {
    webkitSpeechRecognition?: new () => Dictation;
  }) | null)?.webkitSpeechRecognition;
  private recognition?: Dictation;
  readonly canSpeak = !!this.browser?.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined';
  readonly canConverse = !!this.Dictation && this.canSpeak;
  private readonly money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

  constructor() {
    if (this.canSpeak && this.browser) {
      this.playback = new SpeechPlayback(this.browser.speechSynthesis, text => new SpeechSynthesisUtterance(text),
        state => { this.speaking.set(state === 'speaking'); this.preparingSpeech.set(state === 'loading'); },
        error => {
          if (error && this.voiceActive()) this.stopAudio();
          this.voiceError.set(error);
        });
    }
    this.destroyRef.onDestroy(() => this.stopAudio());
    effect(() => {
      this.contextKey();
      untracked(() => this.stopAudio());
      this.voiceError.set('');
    });
    effect(() => {
      const baseline = this.waitingForReply();
      if (baseline === null || !this.voiceActive() || this.busy()) return;
      const reply = this.messages().slice(baseline).reverse().find(message => 'asistente' in message);
      const failed = !!this.error();
      untracked(() => {
        this.waitingForReply.set(null);
        if (failed) this.stopAudio();
        else if (reply && 'asistente' in reply) this.playReply(reply.asistente, () => this.listen());
        else this.listen();
      });
    });
    effect(() => {
      const hasMessages = this.messages().length > 0;
      this.busy();
      this.browser?.requestAnimationFrame(() => {
        if (this.destroyRef.destroyed) return;
        const log = this.host.nativeElement.querySelector('.chat-log');
        if (log) log.scrollTop = hasMessages ? log.scrollHeight : 0;
      });
    });
  }

  setMode(mode: 'text' | 'voice'): void {
    if (this.mode() === mode) return;
    this.stopAudio();
    this.voiceError.set('');
    this.mode.set(mode);
    if (mode === 'text') this.focusComposer();
    else this.browser?.requestAnimationFrame(() => {
      if (!this.destroyRef.destroyed) this.host.nativeElement.querySelector<HTMLButtonElement>('.voice-record')?.focus();
    });
  }

  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.send();
    }
  }

  send(): void {
    const text = this.draft().value.trim();
    if (this.busy() || this.sendBlocked() || this.listening() || !text || text.length > 2000) return;
    this.voiceError.set('');
    this.stopSpeaking();
    this.draft().reset();
    this.messageSent.emit(text);
    this.focusComposer();
  }

  close(): void {
    this.stopAudio();
    if (this.dismissible()) this.closed.emit();
  }

  chooseSuggestion(text: string): void {
    if (this.busy() || this.listening()) return;
    this.draft().setValue(text.slice(0, 2000));
    this.focusComposer();
  }

  newConversation(): void {
    if (this.busy()) return;
    this.stopAudio();
    this.voiceError.set('');
    this.draft().reset();
    this.resetRequested.emit();
    this.focusComposer();
  }

  private focusComposer(): void {
    this.browser?.requestAnimationFrame(() => {
      if (!this.destroyRef.destroyed) this.host.nativeElement.querySelector('textarea')?.focus();
    });
  }

  stopSpeaking(): void {
    this.playback?.stop();
  }

  toggleVoiceConversation(): void {
    if (this.voiceActive()) {
      this.stopAudio();
      return;
    }
    if (!this.canConverse || this.busy() || this.sendBlocked()) return;
    this.stopSpeaking();
    this.voiceError.set('');
    this.voiceActive.set(true);
    this.listen();
  }

  toggleMicrophone(): void {
    if (!this.voiceActive()) return;
    this.muted.update(value => !value);
    if (this.muted()) this.stopListening();
    else if (!this.speaking() && !this.preparingSpeech() && !this.busy()) this.listen();
  }

  interruptVoice(): void {
    if (!this.voiceActive()) return;
    this.stopSpeaking();
    this.muted.set(false);
    this.listen();
  }

  private listen(): void {
    if (!this.voiceActive() || this.muted() || this.recognition || !this.Dictation) return;
    if (this.sendBlocked()) {
      this.stopAudio();
      return;
    }
    const recognition = new this.Dictation();
    this.recognition = recognition;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'es-PE';
    let transcript = '';
    recognition.onstart = () => {
      if (this.recognition === recognition) this.listening.set(true);
    };
    recognition.onresult = event => {
      if (this.recognition !== recognition) return;
      transcript = Array.from(event.results)
        .filter(result => result.isFinal)
        .map(result => result[0].transcript)
        .join(' ').trim();
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      this.recognition = undefined;
      this.listening.set(false);
      if (!transcript || transcript.length > 2000 || this.busy() || this.sendBlocked()) {
        this.stopAudio();
        this.voiceError.set(transcript.length > 2000
          ? 'La consulta supera los 2000 caracteres. Intenta con una pregunta más breve.'
          : 'No se envió la consulta. Puedes volver a hablar o continuar en Chat.');
        return;
      }
      this.waitingForReply.set(this.messages().length);
      this.messageSent.emit(transcript);
    };
    recognition.onerror = event => {
      if (this.recognition !== recognition) return;
      this.stopAudio();
      this.voiceError.set(event.error === 'no-speech'
        ? 'No detectamos voz. Pulsa Iniciar conversación para volver a hablar.'
        : 'No se pudo usar el micrófono. Puedes continuar en Chat.');
    };
    try {
      recognition.start();
    } catch {
      recognition.onerror({ error: 'start-failed' });
    }
  }

  speak(reply: ChatReply): void {
    if (!this.canSpeak) return;
    this.stopAudio();
    this.voiceError.set('');
    this.playReply(reply);
  }

  private playReply(reply: ChatReply, onFinished?: () => void): void {
    const data = reply.datos;
    let details = '';
    if (data?.estadoPagos) {
      const p = data.estadoPagos;
      details = `Monto confirmado: ${this.formatMoney(p.montoTotal)}. ${p.pedidosPagados} pagados, ${p.pagosPendientes} pendientes. ${paymentReportSpeech(p.metodosPagoUtilizados)}`;
    } else if (data?.platosMasVendidos?.length) {
      details = data.platosMasVendidos.join('. ');
    } else if (data?.pedidosAtendidos != null || data?.reservasCompletadas != null) {
      details = `${data?.pedidosAtendidos ?? 0} pedidos atendidos y ${data?.reservasCompletadas ?? 0} reservas completadas.`;
    } else if (data?.horariosMayorDemanda) {
      const entries = Object.entries(data.horariosMayorDemanda);
      if (entries.length) {
        const maxVal = Math.max(...entries.map(([, v]) => v), 0);
        if (maxVal > 0) {
          const peaks = entries.filter(([, v]) => v === maxVal).map(([h]) => h);
          const horarios = peaks.length > 1
            ? `${peaks.slice(0, -1).join(', ')} y ${peaks[peaks.length - 1]}`
            : peaks[0];
          details = peaks.length > 1
            ? `Los picos de demanda fueron a las ${horarios} con ${maxVal} pedidos cada uno.`
            : `El pico de demanda fue a las ${horarios} con ${maxVal} pedidos.`;
        }
      }
    }
    this.playback?.play([reply.mensaje, details].filter(Boolean).join(' '), onFinished);
  }

  parseDishes(dishes: readonly string[]): { nombre: string; cantidad: string }[] {
    return dishes.map(dish => {
      const match = dish.match(/^(.*?)\s*\((\d+)\s*unidades?\)$/i);
      if (match) {
        return { nombre: match[1], cantidad: `${match[2]} uds.` };
      }
      return { nombre: dish, cantidad: '-' };
    });
  }

  getPeakSummary(demand: Record<string, number>): string | null {
    const entries = Object.entries(demand);
    if (!entries.length) return null;
    const max = Math.max(...entries.map(([, v]) => v), 0);
    if (max <= 0) return null;
    const peaks = entries.filter(([, v]) => v === max).map(([h]) => h);
    const joined = peaks.length > 1 ? `${peaks.slice(0, -1).join(', ')} y ${peaks[peaks.length - 1]}` : peaks[0];
    return `${peaks.length > 1 ? 'Picos empatados' : 'Horario pico'}: ${joined} (${max} ped.)`;
  }

  getDemandEntries(demand: Record<string, number>): { hora: string; cantidad: number; percent: number; isPeak: boolean }[] {
    const entries = Object.entries(demand);
    if (!entries.length) return [];
    const max = Math.max(...entries.map(([, v]) => v), 1);
    return entries.map(([hora, cantidad]) => ({
      hora,
      cantidad,
      percent: Math.max(12, Math.round((cantidad / max) * 100)),
      isPeak: cantidad === max && max > 0,
    }));
  }

  formatMoney(amount: number): string {
    return this.money.format(amount);
  }

  private stopAudio(): void {
    this.voiceActive.set(false);
    this.waitingForReply.set(null);
    this.muted.set(false);
    this.stopListening();
    this.stopSpeaking();
  }

  private stopListening(): void {
    const recognition = this.recognition;
    this.recognition = undefined;
    recognition?.abort();
    this.listening.set(false);
  }
}
