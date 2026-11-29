import {Component} from '@angular/core';
import {WorkspaceShell} from '../../../components/workspace-shell/workspace-shell';
import {AssistantChat} from '../../../components/assistant-chat/assistant-chat';
import {environment} from '../../../../environments/environment';

@Component({
  selector: 'rp-cliente-ia',
  imports: [WorkspaceShell, AssistantChat],
  templateUrl: './cliente-ia.html',
  styleUrl: './cliente-ia.css',
})
export class ClienteIaPage {
  readonly available = Boolean(environment.assistantApiUrl);
}