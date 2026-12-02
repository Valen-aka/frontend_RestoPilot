import {ClientLoadingSkeleton} from '../../../components/client-loading-skeleton/client-loading-skeleton';
import {Component, DestroyRef, DOCUMENT, computed, effect, inject, input, untracked} from '@angular/core';
import {toSignal, takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatInputModule} from '@angular/material/input';
import {MatCardModule} from '@angular/material/card';
import {MatTableModule} from '@angular/material/table';
import {MatDialog} from '@angular/material/dialog';
import {WorkspaceShell} from '../../../components/workspace-shell/workspace-shell';
import {AuthService} from '../../../core/services/auth.service';
import {MesaResponse} from '../../../core/models/catalogo-api.model';
import {
  MesaRequest,
  SalonSlotCoord,
  matchSalonGridCoord,
  mesaInteger,
  mesaRequestValid
} from '../../../core/models/mesas.model';
import {MesasMode, MesasStore} from './mesas-store';
import {PlanoMesas} from './plano-mesas';
import {OpMesaDesactivarDialog} from '../../../dialogs/op-mesa-desactivar/op-mesa-desactivar-dialog';

@Component({
  selector: 'rp-mesas-view',
  imports: [
    ClientLoadingSkeleton,
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCardModule,
    MatTableModule,
    WorkspaceShell,
    PlanoMesas
  ],
  templateUrl: './mesas-view.html',
  styleUrl: './mesas-view.css'
})
export class MesasView {
  readonly mode = input<MesasMode>('map');
  readonly store = inject(MesasStore);
  readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);

  readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap
  });
  readonly columns = ['numero', 'capacidad', 'ubicacion', 'estado', 'acciones'];
  private formKey = '';
  private focusRestored = false;

  readonly form = new FormGroup({
    numero: new FormControl<number | null>(null, [
      Validators.required,
      c => (mesaInteger(c.value) ? null : {entero: true})
    ]),
    capacidad: new FormControl<number | null>(null, [
      Validators.required,
      c => (mesaInteger(c.value) ? null : {entero: true})
    ]),
    coordenadaX: new FormControl<number | null>(null, [
      Validators.required,
      c => (typeof c.value === 'number' && Number.isFinite(c.value) ? null : {finita: true})
    ]),
    coordenadaY: new FormControl<number | null>(null, [
      Validators.required,
      c => (typeof c.value === 'number' && Number.isFinite(c.value) ? null : {finita: true})
    ])
  });

  private readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue()
  });

  readonly isCreateMode = computed(() => this.mode() === 'map' || this.mode() === 'new');
  readonly isEditorMode = computed(() => this.isCreateMode() || this.mode() === 'edit');

  readonly selectedCoordX = computed(() => {
    this.values();
    const v = this.form.controls.coordenadaX.getRawValue();
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  });

  readonly selectedCoordY = computed(() => {
    this.values();
    const v = this.form.controls.coordenadaY.getRawValue();
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  });

  readonly selectedSlotLabel = computed(() => {
    const x = this.selectedCoordX();
    const y = this.selectedCoordY();
    if (x === null || y === null) return null;
    const slot = matchSalonGridCoord(x, y);
    if (slot) return slot.label;
    return 'Ubicación heredada conservada (puedes reubicarla en el plano)';
  });

  readonly previewNumero = computed(() => {
    this.values();
    const v = this.form.controls.numero.getRawValue();
    return mesaInteger(v) ? v : null;
  });

  readonly previewCapacidad = computed(() => {
    this.values();
    const v = this.form.controls.capacidad.getRawValue();
    return mesaInteger(v) ? v : null;
  });

  readonly duplicateNumberWarning = computed(() => {
    const num = this.previewNumero();
    if (num === null) return null;
    const editId = this.mode() === 'edit' ? this.store.selected()?.id ?? null : null;
    const conflict = this.store.rows().find(m => m.numero === num && m.id !== editId);
    if (!conflict) return null;
    return `Ya existe la Mesa ${num} (${conflict.activo ? 'activa' : 'inactiva'}) en tu restaurante.`;
  });

  readonly title = computed(
    () =>
      ({
        map: 'Organiza tu salón y mesas',
        list: 'Todas las mesas de tu restaurante',
        new: 'Organiza tu salón y mesas',
        edit: 'Editar mesa',
        state: 'Estado de la mesa',
        blocked: 'Restricciones de la mesa'
      })[this.mode()]
  );

  constructor() {
    effect(() => {
      const mode = this.mode();
      const params = this.params();
      this.store.session();
      untracked(() =>
        this.store.load(mode, params.has('mesaId') ? params.get('mesaId') : params.get('id'))
      );
    });

    effect(() => {
      const state = this.store.state();
      const mode = this.mode();
      const selected = this.store.selected();
      const token = this.store.session()?.accessToken;
      untracked(() => {
        const modeBucket = this.isCreateMode() ? 'create' : mode;
        const key = [token, modeBucket, mode === 'edit' ? selected?.id : ''].join('|');
        if (state === 'ready' && this.isEditorMode() && key !== this.formKey) {
          this.formKey = key;
          if (mode === 'edit' && selected) {
            this.form.reset({
              numero: selected.numero,
              capacidad: selected.capacidad,
              coordenadaX: selected.coordenadaX,
              coordenadaY: selected.coordenadaY
            });
            this.document.defaultView?.scrollTo({top: 0, behavior: 'smooth'});
          } else {
            this.resetForm();
          }
        }
        if (state === 'ready' && mode === 'list' && !this.focusRestored) {
          const id = this.document.defaultView?.history.state?.focusMesaId;
          if (Number.isSafeInteger(id)) {
            setTimeout(() => {
              if (this.destroyRef.destroyed) return;
              const el = this.document.getElementById('mesa-state-' + id);
              el?.focus({preventScroll: true});
              this.focusRestored = !!el;
            }, 0);
          }
        }
      });
    });

    effect(() => {
      const busy = this.store.busy();
      untracked(() =>
        busy ? this.form.disable({emitEvent: false}) : this.form.enable({emitEvent: false})
      );
    });
  }

  onSlotSelected(slot: SalonSlotCoord): void {
    this.form.patchValue({
      coordenadaX: slot.x,
      coordenadaY: slot.y
    });
    this.form.controls.coordenadaX.markAsDirty();
    this.form.controls.coordenadaY.markAsDirty();
    this.form.markAsDirty();
  }

  resetForm(): void {
    this.form.reset({
      numero: null,
      capacidad: null,
      coordenadaX: null,
      coordenadaY: null
    });
  }

  ubicacionLabel(mesa: MesaResponse): string {
    const slot = matchSalonGridCoord(mesa.coordenadaX, mesa.coordenadaY);
    if (slot) return slot.label;
    if (mesa.coordenadaX !== null && mesa.coordenadaY !== null) {
      return 'Ubicación heredada (reubicable)';
    }
    return 'Sin ubicación';
  }

  save(): void {
    this.form.markAllAsTouched();
    const raw = this.form.getRawValue() as MesaRequest;
    if (this.form.invalid || !mesaRequestValid(raw) || !this.store.canWrite()) return;
    if (this.duplicateNumberWarning()) return;
    const wasEdit = this.mode() === 'edit';
    this.store.save(raw, () => {
      if (wasEdit) {
        void this.router.navigate(['/operacion/mesas']);
      } else {
        this.resetForm();
      }
    });
  }

  changeState(): void {
    const mesa = this.store.selected();
    if (!mesa || !this.store.canWrite()) return;
    if (!mesa.activo) {
      this.store.change(true, () => this.returnToList(mesa.id));
      return;
    }
    this.dialog
      .open(OpMesaDesactivarDialog, {
        data: mesa,
        width: '30rem',
        maxWidth: 'calc(100vw - 2rem)',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
        ariaLabel: 'Confirmar desactivación de Mesa ' + mesa.numero
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(ok => {
        if (ok === true) this.store.change(false, () => this.returnToList(mesa.id));
      });
  }

  private returnToList(id: number): void {
    void this.router.navigate(['/operacion/mesas/lista'], {state: {focusMesaId: id}});
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/auth/login']);
  }
}
