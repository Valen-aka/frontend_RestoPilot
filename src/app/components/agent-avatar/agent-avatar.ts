import { Component, computed, input } from '@angular/core';

export type AgentAvatarVariant = 'client' | 'admin';
export type AgentAvatarState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

@Component({
  selector: 'rp-agent-avatar',
  host: { 'aria-hidden': 'true', '[attr.data-state]': 'state()' },
  templateUrl: './agent-avatar.html',
  styleUrl: './agent-avatar.css',
})
export class AgentAvatar {
  readonly state = input<AgentAvatarState>('idle');
  readonly variant = input<AgentAvatarVariant>('client');
  readonly imageSource = computed(() => {
    const prefix = this.variant() === 'admin' ? 'avatar-admin' : 'avatar';
    return `assets/asistente/${prefix}-${this.state()}.webp`;
  });
}
