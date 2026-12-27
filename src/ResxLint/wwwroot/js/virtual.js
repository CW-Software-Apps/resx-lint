// Draws only the rows that are on screen, so a project with thousands of keys scrolls as smoothly as a small one.

const EXTRA_ROWS = 8; // drawn above and below the visible part, so fast scrolling does not show gaps

export class VirtualList {
  /**
   * @param {HTMLElement} scroller element that scrolls (position: relative)
   * @param {HTMLElement} space element inside it that gets the height of all rows
   * @param {number} rowHeight in px; must match the height in screens.css
   * @param {(item: { name: string }, index: number) => string} render HTML of one row, a single element
   */
  constructor(scroller, space, rowHeight, render) {
    Object.assign(this, { scroller, space, rowHeight, render, items: [], rows: new Map(), names: new WeakMap() }); // rows: index -> element; names: element -> key
    scroller.addEventListener('scroll', () => this.draw(), { passive: true });
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(scroller);
  }

  setItems(items) {
    this.items = items;
    this.space.style.height = `${items.length * this.rowHeight}px`;
    this.refresh();
  }

  /** Draws the visible rows again, except the one being typed in, which would lose the cursor. */
  refresh() {
    const typing = document.activeElement?.matches('textarea') ? document.activeElement : null;
    let kept = null;
    for (const [index, row] of this.rows) {
      this.rows.delete(index);
      if (typing && row.contains(typing)) kept = row; else row.remove();
    }
    if (kept) {
      // Its item may be at another position now, or gone.
      const index = this.items.findIndex(item => item.name === this.names.get(kept));
      if (index < 0) kept.remove(); else this.place(kept, index);
    }
    this.draw();
  }

  draw() {
    const top = this.scroller.scrollTop - this.space.offsetTop;
    const first = Math.max(0, Math.floor(top / this.rowHeight) - EXTRA_ROWS);
    const last = Math.min(this.items.length, Math.ceil((top + this.scroller.clientHeight) / this.rowHeight) + EXTRA_ROWS);
    for (const [index, row] of this.rows) {
      if (index < first || index >= last) { row.remove(); this.rows.delete(index); }
    }
    for (let i = first; i < last; i++) {
      if (this.rows.has(i)) continue;
      const box = document.createElement('template');
      box.innerHTML = this.render(this.items[i], i).trim();
      const row = box.content.firstElementChild;
      this.names.set(row, this.items[i].name);
      // Kept in order, so Tab goes through the rows the way they are seen.
      const next = Math.min(...[...this.rows.keys()].filter(index => index > i));
      this.space.insertBefore(row, this.rows.get(next) ?? null);
      this.place(row, i);
    }
  }
  place(row, index) {
    row.style.top = `${index * this.rowHeight}px`;
    this.rows.set(index, row);
  }

  /** Scrolls only when the row is not fully visible. */
  reveal(index) {
    if (index < 0) return;
    const top = index * this.rowHeight, bottom = top + this.rowHeight + this.space.offsetTop;
    const { scrollTop, clientHeight } = this.scroller;
    // A sticky header covers the first offsetTop pixels, so "visible" starts below it.
    if (top < scrollTop) this.scroller.scrollTop = top;
    else if (bottom > scrollTop + clientHeight) this.scroller.scrollTop = bottom - clientHeight;
    this.draw();
  }

  destroy() { this.resize.disconnect(); }
}
