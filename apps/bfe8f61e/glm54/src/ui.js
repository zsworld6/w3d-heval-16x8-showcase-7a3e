const OBJECT_SPECS_NAME = {
  'plinth-assembly': 'Plinth assembly',
  'wall-panels': 'Wall panels',
  'gallery-bench': 'Gallery bench',
  'lighting-rig': 'Lighting rig',
};

const OBJECT_META = {
  'plinth-assembly': { index: '01', children: '4 children', accent: '#a8d947' },
  'wall-panels': { index: '02', children: '3 children', accent: '#8d9b94' },
  'gallery-bench': { index: '03', children: '2 children', accent: '#b98350' },
  'lighting-rig': { index: '04', children: '2 children', accent: '#666860' },
};

function el(id) {
  return document.getElementById(id);
}

export function createUI(handlers) {
  const elements = {
    select: el('element-select'),
    posX: el('pos-x-input'),
    posZ: el('pos-z-input'),
    rotation: el('rot-input'),
    visibility: el('visibility-toggle'),
    visibilityState: el('visibility-state'),
    summaryName: el('summary-name'),
    summaryKind: el('summary-kind'),
    summarySwatch: el('summary-swatch'),
    hudSelection: el('hud-selection'),
    planObject: el('plan-object'),
    planX: el('plan-x'),
    planZ: el('plan-z'),
    viewLabel: el('view-label'),
    boundsButton: el('bounds-btn'),
    saveState: el('save-state'),
    undo: el('undo-btn'),
    redo: el('redo-btn'),
    revisionList: el('revision-list'),
    revisionCount: el('revision-count'),
    toastStack: el('toast-stack'),
    tabArrange: el('tab-arrange'),
    tabRevisions: el('tab-revisions'),
    panelArrange: el('panel-arrange'),
    panelRevisions: el('panel-revisions'),
    modalBackdrop: el('modal-backdrop'),
    revisionModal: el('revision-modal'),
    confirmModal: el('confirm-modal'),
    revisionName: el('revision-name'),
    revisionNameError: el('revision-name-error'),
  };

  let toastTimer = 0;
  let currentSelectedId = 'plinth-assembly';
  let bound = false;

  function format(value, digits = 2) {
    if (!Number.isFinite(value)) return '—';
    return value.toFixed(digits).replace('-', '−');
  }

  function toast(message, type = 'info', duration = 3400) {
    clearTimeout(toastTimer);
    elements.toastStack.innerHTML = '';
    const node = document.createElement('div');
    node.className = `toast is-${type}`;
    node.innerHTML = `<span class="toast-icon">${type === 'error' ? '!' : '✓'}</span><span>${message}</span>`;
    elements.toastStack.appendChild(node);
    toastTimer = window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 220);
    }, duration);
  }

  function showTab(name) {
    const isArrange = name === 'arrange';
    elements.tabArrange.classList.toggle('is-active', isArrange);
    elements.tabRevisions.classList.toggle('is-active', !isArrange);
    elements.tabArrange.setAttribute('aria-selected', String(isArrange));
    elements.tabRevisions.setAttribute('aria-selected', String(!isArrange));
    elements.panelArrange.hidden = !isArrange;
    elements.panelRevisions.hidden = isArrange;
  }

  function setTransformError(message = '') {
    const hasError = Boolean(message);
    for (const input of [elements.posX, elements.posZ, elements.rotation]) {
      input.classList.toggle('is-invalid', hasError);
      input.closest('.input-shell').classList.toggle('has-error', hasError);
    }
    elements.posX.closest('.control-section').querySelector('.field-error').textContent = message;
  }

  function updatePlan(id, item) {
    const spec = OBJECT_META[id];
    elements.planObject.style.left = `${((item.x + 6.4) / 12.8) * 100}%`;
    elements.planObject.style.top = `${((item.z + 4.4) / 8.8) * 100}%`;
    elements.planObject.style.transform = `translate(-50%, -50%) rotate(${item.rotationY}deg)`;
    elements.planObject.classList.toggle('is-hidden', !item.visible);
    elements.planObject.style.background = item.visible ? spec.accent : 'transparent';
    elements.planX.textContent = format(item.x);
    elements.planZ.textContent = format(item.z);
  }

  function syncSelection(id, item) {
    currentSelectedId = id;
    const spec = OBJECT_META[id];
    elements.select.value = id;
    elements.summaryName.textContent = OBJECT_SPECS_NAME[id];
    elements.summaryKind.textContent = `Group · ${spec.children}`;
    elements.summarySwatch.style.background = spec.accent;
    elements.hudSelection.textContent = elements.summaryName.textContent;
    elements.posX.value = format(item.x);
    elements.posZ.value = format(item.z);
    elements.rotation.value = format(item.rotationY, 0);
    elements.visibility.checked = item.visible;
    elements.visibilityState.textContent = item.visible ? 'VISIBLE' : 'HIDDEN';
    elements.visibilityState.classList.toggle('is-muted', !item.visible);
    elements.planObject.style.width = id === 'wall-panels' ? '27px' : id === 'gallery-bench' ? '25px' : '20px';
    elements.planObject.style.height = id === 'wall-panels' ? '11px' : '14px';
    updatePlan(id, item);
  }

  function bind() {
    if (bound) return;
    bound = true;
    elements.select.addEventListener('change', () => handlers.onSelect(elements.select.value));
    for (const input of [elements.posX, elements.posZ, elements.rotation]) {
      input.addEventListener('input', () => {
        input.dataset.invalid = 'false';
        input.classList.remove('is-invalid');
        input.closest('.input-shell').classList.remove('has-error');
      });
      input.addEventListener('blur', () => {
        if (input.dataset.invalid === 'true') {
          input.dataset.invalid = 'false';
          handlers.onRefresh();
          return;
        }
        handlers.onCommit(input.id === 'pos-x-input' ? 'x' : input.id === 'pos-z-input' ? 'z' : 'rotationY', input.value);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          input.blur();
        } else if (event.key === 'Escape') {
          input.dataset.invalid = 'false';
          handlers.onRefresh();
          input.blur();
        }
      });
    }
    elements.visibility.addEventListener('change', () => handlers.onVisibility(elements.visibility.checked));
    elements.boundsButton.addEventListener('click', () => handlers.onToggleBounds());
    elements.undo.addEventListener('click', () => handlers.onUndo());
    elements.redo.addEventListener('click', () => handlers.onRedo());
    elements.tabArrange.addEventListener('click', () => showTab('arrange'));
    elements.tabRevisions.addEventListener('click', () => handlers.onRevisionsOpen());
    document.querySelectorAll('[data-view]').forEach((button) => {
      button.addEventListener('click', () => handlers.onView(button.dataset.view));
    });
    el('reset-camera-btn').addEventListener('click', () => handlers.onView('overview'));
    el('focus-btn').addEventListener('click', () => handlers.onFocus());
    el('save-revision-btn').addEventListener('click', () => handlers.onSaveRequest());
    el('revision-save-card').addEventListener('click', () => handlers.onSaveRequest());
    el('export-btn').addEventListener('click', () => handlers.onExport());
    el('modal-close-btn').addEventListener('click', () => closeModals());
    el('modal-cancel-btn').addEventListener('click', () => closeModals());
    el('confirm-cancel-btn').addEventListener('click', () => closeModals());
    el('modal-backdrop').addEventListener('pointerdown', (event) => {
      if (event.target === elements.modalBackdrop) closeModals();
    });
    el('revision-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = elements.revisionName.value.trim();
      if (!name) {
        elements.revisionName.classList.add('is-invalid');
        elements.revisionNameError.textContent = 'Give the revision a name before saving.';
        elements.revisionName.focus();
        return;
      }
      handlers.onSaveConfirm(name);
    });
    el('import-browse-btn').addEventListener('click', () => el('import-input').click());
    el('import-input').addEventListener('change', (event) => {
      const [file] = event.target.files;
      if (file) handlers.onImport(file);
      event.target.value = '';
    });
    el('reset-layout-btn').addEventListener('click', () => handlers.onReset());
    el('revision-list').addEventListener('click', (event) => {
      const loadButton = event.target.closest('[data-load]');
      if (loadButton) handlers.onLoad(loadButton.dataset.load);
      const deleteButton = event.target.closest('[data-delete]');
      if (deleteButton) handlers.onDeleteRequest(deleteButton.dataset.delete);
    });
    el('confirm-delete-btn').addEventListener('click', () => handlers.onDeleteConfirm());
  }

  function closeModals() {
    elements.modalBackdrop.hidden = true;
    elements.revisionModal.hidden = true;
    elements.confirmModal.hidden = true;
    elements.revisionName.classList.remove('is-invalid');
    elements.revisionNameError.textContent = '';
    document.body.style.overflow = '';
  }

  function openRevisionModal() {
    elements.modalBackdrop.hidden = false;
    elements.revisionModal.hidden = false;
    elements.confirmModal.hidden = true;
    elements.revisionName.value = '';
    elements.revisionName.classList.remove('is-invalid');
    elements.revisionNameError.textContent = '';
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => elements.revisionName.focus(), 80);
  }

  function openConfirmModal(name) {
    elements.modalBackdrop.hidden = false;
    elements.confirmModal.hidden = false;
    elements.revisionModal.hidden = true;
    el('confirm-copy').textContent = `"${name}" will be removed from this browser. The active gallery layout stays exactly as it is.`;
    document.body.style.overflow = 'hidden';
  }

  function renderRevisions(revisions, activeId) {
    elements.revisionCount.textContent = `${String(revisions.length).padStart(2, '0')} saved`;
    if (!revisions.length) {
      elements.revisionList.innerHTML = '<p class="empty-state">No saved layouts yet.</p>';
      return;
    }
    elements.revisionList.innerHTML = revisions.map((revision, index) => `
      <article class="revision-item ${revision.id === activeId ? 'is-active' : ''}" style="animation-delay:${Math.min(index * 35, 160)}ms">
        <button class="revision-main" type="button" data-load="${revision.id}" title="Load ${escapeHtml(revision.name)}">
          <strong>${escapeHtml(revision.name)}</strong>
          <small>${revisionDate(revision.createdAt)}</small>
        </button>
        ${revision.id === activeId ? '<span class="revision-badge">ACTIVE</span>' : ''}
        <button class="revision-delete icon-btn" type="button" data-delete="${revision.id}" aria-label="Delete ${escapeHtml(revision.name)}" title="Delete revision">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </article>
    `).join('');
  }

  function revisionDate(value) {
    try {
      return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
    } catch {
      return 'Saved locally';
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[character]));
  }

  function setSaveState(label, dirty = false) {
    elements.saveState.textContent = label;
    elements.saveState.style.color = dirty ? 'var(--ink-soft)' : '';
  }

  function setView(name) {
    elements.viewLabel.textContent = name === 'overview' ? 'Overview' : name === 'person' ? 'Person view' : 'Free orbit';
    document.querySelectorAll('[data-view]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.view === name);
    });
  }

  function syncHistory(canUndo, canRedo) {
    elements.undo.disabled = !canUndo;
    elements.redo.disabled = !canRedo;
  }

  function setBounds(active) {
    elements.boundsButton.setAttribute('aria-pressed', String(active));
  }

  function markDirty(isDirty) {
    elements.saveState.textContent = isDirty ? 'Unsaved changes' : 'Saved locally';
  }

  bind();

  return {
    elements,
    syncSelection,
    syncHistory,
    setTransformError,
    showTab,
    toast,
    setSaveState,
    setView,
    setBounds,
    markDirty,
    renderRevisions,
    openRevisionModal,
    openConfirmModal,
    closeModals,
    get selectedId() {
      return currentSelectedId;
    },
  };
}
