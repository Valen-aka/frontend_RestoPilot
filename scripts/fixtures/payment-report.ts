// Isolated data for the real report view and reusable assistant panel. No bank operation.
import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouterOutlet } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { API_SESSION } from '../../src/app/core/auth/api-session';
import { AuthService } from '../../src/app/core/services/auth.service';
import { CatalogoService } from '../../src/app/core/services/catalogo.service';
import { ReportesView } from '../../src/app/pages/operacion/reportes-ui/reportes-view';
import { ChatPanel } from '../../src/app/components/chat-panel/chat-panel';
import { ChatMessage } from '../../src/app/components/chat-panel/chat-message.model';

const session=signal({subject:'qa',role:'DUENO',accessToken:'test-only',expiresAt:Date.now()+3600000,restauranteId:7});
@Component({selector:'rp-payment-fixture',imports:[ReportesView,ChatPanel],template:`
 <rp-reportes-view [payments]="true" />
 <div style="width:min(900px,100%);height:760px;margin:16px auto"><rp-chat-panel [messages]="messages()" (messageSent)="reply($event)" /></div>
`})
class PaymentFixture {
 readonly http=inject(HttpTestingController);
 readonly messages=signal<ChatMessage[]>([]);
 counts:Record<string,number>={PLIN:20,YAPE:20,TARJETA:19,EFECTIVO:21,TRANSFERENCIA:3};
 constructor(){Object.assign(window,{paymentQA:this});}
 payments(){return {montoTotal:830,pedidosPagados:Object.values(this.counts).reduce((a,b)=>a+b,0),pagosPendientes:1,metodosPagoUtilizados:this.counts};}
 resolve(){this.http.expectOne(req=>req.url.endsWith('/reportes/pagos')).flush({mensaje:'Generado',platosMasVendidos:null,horariosMayorDemanda:null,volumenAtenciones:null,ocupacionMesasPorcentaje:null,pedidosAtendidos:null,reservasCompletadas:null,estadoPagos:this.payments()});}
 reply(text:string){this.messages.set([{usuario:text},{asistente:{estado:'ANSWER',mensaje:'Pagos del período consultado.',datos:{fechaInicio:'2026-12-01',fechaFin:'2026-12-03',moneda:'PEN',estadoPagos:this.payments()}}}]);}
}
@Component({selector:'rp-root',imports:[RouterOutlet],template:'<router-outlet />'}) class Root {}
bootstrapApplication(Root,{providers:[provideRouter([{path:'operacion/reportes/pagos',component:PaymentFixture}]),provideHttpClient(),provideHttpClientTesting(),
 {provide:API_SESSION,useValue:session},{provide:AuthService,useValue:{session,logout(){}}},
 {provide:CatalogoService,useValue:{restaurante:()=>of({id:7,nombre:'Restaurante QA',activo:true,abierto:true,aceptaDelivery:true,tieneAtencionFisica:true,horaApertura:null,horaCierre:null,direccion:null})}},
]}).catch(console.error);
