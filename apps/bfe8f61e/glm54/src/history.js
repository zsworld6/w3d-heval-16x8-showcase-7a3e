import { cloneLayout, layoutsMatch } from './catalog.js';

const MAX_HISTORY = 60;

export class LayoutHistory {
  constructor(initialLayout, onChange) {
    this.onChange = onChange;
    this.reset(initialLayout);
  }

  reset(layout) {
    this.entries = [{ layout: cloneLayout(layout), label: 'Opening arrangement' }];
    this.index = 0;
    this.emit();
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index < this.entries.length - 1;
  }

  get current() {
    return this.entries[this.index];
  }

  push(layout, label) {
    if (layoutsMatch(this.current.layout, layout)) return;
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push({ layout: cloneLayout(layout), label });
    if (this.entries.length > MAX_HISTORY) this.entries.shift();
    this.index = this.entries.length - 1;
    this.emit();
  }

  undo() {
    if (!this.canUndo) return null;
    this.index -= 1;
    this.emit();
    return this.current.layout;
  }

  redo() {
    if (!this.canRedo) return null;
    this.index += 1;
    this.emit();
    return this.current.layout;
  }

  emit() {
    this.onChange?.({
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      label: this.current.label,
    });
  }
}
