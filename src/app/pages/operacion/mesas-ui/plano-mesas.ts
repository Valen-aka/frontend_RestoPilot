import {Component, computed, effect, input, output, signal} from '@angular/core';
import {CommonModule} from '@angular/common';
import {RouterLink} from '@angular/router';
import {MatButtonModule} from '@angular/material/button';
import {MesaResponse} from '../../../core/models/catalogo-api.model';
import {
  buildSalonGrid,
  matchSalonGridCoord,
  SalonGridCell,
  SalonSlotCoord
} from '../../../core/models/mesas.model';

@Component({
  selector: 'rp-plano-mesas',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule],
  templateUrl: './plano-mesas.html',
  styleUrl: './plano-mesas.css'
})
export class PlanoMesas {
  readonly mesas = input<readonly MesaResponse[]>([]);
  readonly editingMesaId = input<number | null>(null);
  readonly selectedSlotX = input<number | null>(null);
  readonly selectedSlotY = input<number | null>(null);
  readonly previewNumero = input<number | null>(null);
  readonly previewCapacidad = input<number | null>(null);
  readonly allowPick = input<boolean>(true);

  readonly slotSelected = output<SalonSlotCoord>();

  readonly inspectedMesaId = signal<number | null>(null);
  readonly windowPanes = Array.from({length: 16}, (_, i) => i);

  constructor() {
    effect(() => {
      const rows = this.mesas();
      const currentId = this.inspectedMesaId();
      if (currentId !== null && !rows.some(r => r.id === currentId)) {
        this.inspectedMesaId.set(null);
      }
    });
  }

  readonly gridCells = computed(() =>
    buildSalonGrid(this.mesas(), {
      editingMesaId: this.editingMesaId(),
      targetX: this.selectedSlotX(),
      targetY: this.selectedSlotY()
    })
  );

  readonly previewSlot = computed(() =>
    matchSalonGridCoord(this.selectedSlotX(), this.selectedSlotY())
  );

  readonly inspectedCell = computed(() => {
    const id = this.inspectedMesaId();
    if (id === null) return null;
    return this.gridCells().find(c => c.mesa?.id === id) ?? null;
  });

  readonly hasLegacyOffGrid = computed(() =>
    this.gridCells().some(c => c.mesa !== null && c.offGrid)
  );

  padTwoDigits(n: number): string {
    return String(n).padStart(2, '0');
  }

  isPreviewCell(cell: SalonGridCell): boolean {
    const slot = this.previewSlot();
    if (!slot || slot.row !== cell.row || slot.col !== cell.col) return false;
    return cell.mesa === null || cell.mesa.id === this.editingMesaId();
  }

  isEditingOriginalCell(cell: SalonGridCell): boolean {
    return (
      this.editingMesaId() !== null &&
      cell.mesa?.id === this.editingMesaId() &&
      !this.previewSlot()
    );
  }

  isSelectedCell(cell: SalonGridCell): boolean {
    if (this.isPreviewCell(cell) || this.isEditingOriginalCell(cell)) return true;
    return cell.mesa !== null && this.inspectedMesaId() === cell.mesa.id;
  }

  previewTitle(cell: SalonGridCell): string {
    const num = this.previewNumero();
    if (typeof num === 'number' && Number.isInteger(num) && num > 0) {
      return this.padTwoDigits(num);
    }
    if (cell.mesa) return this.padTwoDigits(cell.mesa.numero);
    return '+';
  }

  previewSubtitle(): string {
    const cap = this.previewCapacidad();
    if (typeof cap === 'number' && Number.isInteger(cap) && cap > 0) {
      return `${cap} pers.`;
    }
    return this.editingMesaId() !== null ? 'Editando' : 'Elegida';
  }

  onCellClick(cell: SalonGridCell): void {
    if (this.isPreviewCell(cell)) {
      if (cell.mesa && cell.mesa.id === this.editingMesaId()) {
        this.inspectedMesaId.set(cell.mesa.id);
      }
      return;
    }

    if (cell.mesa !== null) {
      this.inspectedMesaId.set(
        this.inspectedMesaId() === cell.mesa.id ? null : cell.mesa.id
      );
      return;
    }

    if (!this.allowPick()) return;
    this.inspectedMesaId.set(null);
    this.slotSelected.emit({
      row: cell.row,
      col: cell.col,
      x: cell.x,
      y: cell.y,
      label: cell.label
    });
  }

  cellAriaLabel(cell: SalonGridCell): string {
    if (this.isPreviewCell(cell)) {
      return `Ubicación seleccionada (${cell.label}) para Mesa ${this.previewTitle(cell)}`;
    }
    if (cell.mesa) {
      const m = cell.mesa;
      return `Mesa ${this.padTwoDigits(m.numero)}, ${m.capacidad} personas, ${m.activo ? 'activa' : 'inactiva'}, ${cell.label}`;
    }
    return `Espacio disponible en ${cell.label}. Haz clic para ubicar la mesa aquí.`;
  }
}
