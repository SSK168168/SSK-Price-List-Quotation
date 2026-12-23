import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampIndex,
  isImeComposingEvent,
  moveListIndex,
  shouldAllowHorizontalCellJump,
  shouldHandleEnterKey,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from './keyboardNav.ts';

test('clampIndex clamps out-of-range indices and returns -1 on empty lists', () => {
  assert.equal(clampIndex(0, 0), -1);
  assert.equal(clampIndex(-3, 5), 0);
  assert.equal(clampIndex(2, 5), 2);
  assert.equal(clampIndex(9, 5), 4);
});

test('moveListIndex steps up and down safely across list items', () => {
  assert.equal(moveListIndex(-1, 1, 4), 0);
  assert.equal(moveListIndex(-1, -1, 4), 3);
  assert.equal(moveListIndex(0, 1, 4), 1);
  assert.equal(moveListIndex(3, 1, 4), 3);
  assert.equal(moveListIndex(0, -1, 4), 0);
  assert.equal(moveListIndex(2, -1, 4), 1);
  assert.equal(moveListIndex(0, 1, 0), -1);
});

test('isImeComposingEvent detects native and synthetic IME composition', () => {
  assert.equal(isImeComposingEvent({ isComposing: true }), true);
  assert.equal(isImeComposingEvent({ keyCode: 229 }), true);
  assert.equal(isImeComposingEvent({ nativeEvent: { isComposing: true } }), true);
  assert.equal(isImeComposingEvent({ isComposing: false, keyCode: 13 }), false);
});

test('shouldAllowHorizontalCellJump allows full selection and edge carets while preserving mid-text editing', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  const prevHtmlInput = globalThis.HTMLInputElement;
  const prevHtmlTextArea = globalThis.HTMLTextAreaElement;
  const prevHtmlSelect = globalThis.HTMLSelectElement;

  class MockHTMLElement extends EventTarget {}
  class MockHTMLInputElement extends MockHTMLElement {
    type = 'text';
    value = '';
    selectionStart: number | null = 0;
    selectionEnd: number | null = 0;
  }
  class MockHTMLTextAreaElement extends MockHTMLElement {}
  class MockHTMLSelectElement extends MockHTMLElement {}

  Object.assign(globalThis, {
    HTMLElement: MockHTMLElement,
    HTMLInputElement: MockHTMLInputElement,
    HTMLTextAreaElement: MockHTMLTextAreaElement,
    HTMLSelectElement: MockHTMLSelectElement,
  });

  try {
    const input = new MockHTMLInputElement();
    input.value = '123';
    // Full selection (focus select)
    input.selectionStart = 0;
    input.selectionEnd = 3;
    assert.equal(shouldAllowHorizontalCellJump(input, 'right'), true);
    assert.equal(shouldAllowHorizontalCellJump(input, 'left'), true);

    // Caret in the middle of text
    input.selectionStart = 1;
    input.selectionEnd = 1;
    assert.equal(shouldAllowHorizontalCellJump(input, 'right'), false);
    assert.equal(shouldAllowHorizontalCellJump(input, 'left'), false);

    // Caret at edges
    input.selectionStart = 0;
    input.selectionEnd = 0;
    assert.equal(shouldAllowHorizontalCellJump(input, 'left'), true);
    assert.equal(shouldAllowHorizontalCellJump(input, 'right'), false);

    input.selectionStart = 3;
    input.selectionEnd = 3;
    assert.equal(shouldAllowHorizontalCellJump(input, 'right'), true);
    assert.equal(shouldAllowHorizontalCellJump(input, 'left'), false);

    const checkbox = new MockHTMLInputElement();
    checkbox.type = 'checkbox';
    assert.equal(shouldAllowHorizontalCellJump(checkbox, 'right'), true);
  } finally {
    Object.assign(globalThis, {
      HTMLElement: prevHtmlElement,
      HTMLInputElement: prevHtmlInput,
      HTMLTextAreaElement: prevHtmlTextArea,
      HTMLSelectElement: prevHtmlSelect,
    });
  }
});

test('shouldHandleGlobalSearchShortcut matches plain f/F outside text inputs only', async () => {
  const { shouldHandleGlobalSearchShortcut } = await import('./keyboardNav.ts');
  const prevHtmlElement = globalThis.HTMLElement;
  const prevHtmlInput = globalThis.HTMLInputElement;
  const prevHtmlTextArea = globalThis.HTMLTextAreaElement;
  const prevHtmlSelect = globalThis.HTMLSelectElement;

  class MockHTMLElement extends EventTarget {
    isContentEditable = false;
  }
  class MockHTMLInputElement extends MockHTMLElement {
    type = 'text';
  }
  class MockHTMLTextAreaElement extends MockHTMLElement {}
  class MockHTMLSelectElement extends MockHTMLElement {}

  Object.assign(globalThis, {
    HTMLElement: MockHTMLElement,
    HTMLInputElement: MockHTMLInputElement,
    HTMLTextAreaElement: MockHTMLTextAreaElement,
    HTMLSelectElement: MockHTMLSelectElement,
  });

  try {
    const body = new MockHTMLElement();
    const input = new MockHTMLInputElement();
    const textarea = new MockHTMLTextAreaElement();
    const select = new MockHTMLSelectElement();

    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', target: body }), true);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'F', target: body }), true);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', target: body }), true);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', code: 'KeyF', target: body }), true);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'Unidentified', code: 'KeyF', target: body }), true);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', ctrlKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', metaKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', altKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', isComposing: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', target: input }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', target: textarea }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'ด', target: select }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', ctrlKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', metaKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', altKey: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', isComposing: true, target: body }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', target: input }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', target: textarea }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'f', target: select }), false);
    assert.equal(shouldHandleGlobalSearchShortcut({ key: 'k', target: body }), false);
  } finally {
    Object.assign(globalThis, {
      HTMLElement: prevHtmlElement,
      HTMLInputElement: prevHtmlInput,
      HTMLTextAreaElement: prevHtmlTextArea,
      HTMLSelectElement: prevHtmlSelect,
    });
  }
});

test('shouldHandleEscapeKey, shouldHandleEnterKey, and shouldTriggerDialogEnter guard IME, modifiers, and inputs', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  const prevHtmlInput = globalThis.HTMLInputElement;
  const prevHtmlTextArea = globalThis.HTMLTextAreaElement;
  const prevHtmlSelect = globalThis.HTMLSelectElement;

  class MockHTMLElement extends EventTarget {
    tagName = 'DIV';
    isContentEditable = false;
    constructor(tagName = 'DIV') {
      super();
      this.tagName = tagName;
    }
  }
  class MockHTMLInputElement extends MockHTMLElement {
    type = 'text';
    constructor(type = 'text') {
      super('INPUT');
      this.type = type;
    }
  }
  class MockHTMLTextAreaElement extends MockHTMLElement {
    constructor() {
      super('TEXTAREA');
    }
  }
  class MockHTMLSelectElement extends MockHTMLElement {
    constructor() {
      super('SELECT');
    }
  }

  Object.assign(globalThis, {
    HTMLElement: MockHTMLElement,
    HTMLInputElement: MockHTMLInputElement,
    HTMLTextAreaElement: MockHTMLTextAreaElement,
    HTMLSelectElement: MockHTMLSelectElement,
  });

  try {
    assert.equal(shouldHandleEscapeKey({ key: 'Escape' }), true);
    assert.equal(shouldHandleEscapeKey({ key: 'Escape', isComposing: true }), false);
    assert.equal(shouldHandleEscapeKey({ key: 'Escape', keyCode: 229 }), false);
    assert.equal(shouldHandleEscapeKey({ key: 'Escape', ctrlKey: true }), false);
    assert.equal(shouldHandleEscapeKey({ key: 'Enter' }), false);

    const div = new MockHTMLElement('DIV');
    const btn = new MockHTMLElement('BUTTON');
    const input = new MockHTMLInputElement('text');
    const checkbox = new MockHTMLInputElement('checkbox');
    const textarea = new MockHTMLTextAreaElement();

    assert.equal(shouldHandleEnterKey({ key: 'Enter', target: div }), true);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', isComposing: true, target: div }), false);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', shiftKey: true, target: div }), false);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', ctrlKey: true, target: div }), false);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', target: textarea }), false);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', target: btn }), false);
    assert.equal(shouldHandleEnterKey({ key: 'Enter', target: btn }, { allowButton: true }), true);

    assert.equal(shouldTriggerDialogEnter({ key: 'Enter', target: div }), true);
    assert.equal(shouldTriggerDialogEnter({ key: 'Enter', target: input }), false);
    assert.equal(shouldTriggerDialogEnter({ key: 'Enter', target: checkbox }), false);
    assert.equal(shouldTriggerDialogEnter({ key: 'Enter', target: textarea }), false);
    assert.equal(shouldTriggerDialogEnter({ key: 'Enter', target: btn }), false);
  } finally {
    Object.assign(globalThis, {
      HTMLElement: prevHtmlElement,
      HTMLInputElement: prevHtmlInput,
      HTMLTextAreaElement: prevHtmlTextArea,
      HTMLSelectElement: prevHtmlSelect,
    });
  }
});

test('shouldHandleProductSpotlightShortcut handles Ctrl+Space everywhere and Slash outside inputs, guarding IME and modifiers', async () => {
  const { shouldHandleProductSpotlightShortcut, shouldHandleCommandPaletteShortcut } = await import(
    './keyboardNav.ts'
  );
  const prevHtmlElement = globalThis.HTMLElement;
  const prevHtmlInput = globalThis.HTMLInputElement;
  const prevHtmlTextArea = globalThis.HTMLTextAreaElement;
  const prevHtmlSelect = globalThis.HTMLSelectElement;

  class MockHTMLElement extends EventTarget {
    isContentEditable = false;
  }
  class MockHTMLInputElement extends MockHTMLElement {
    type = 'text';
  }
  class MockHTMLTextAreaElement extends MockHTMLElement {}
  class MockHTMLSelectElement extends MockHTMLElement {}

  Object.assign(globalThis, {
    HTMLElement: MockHTMLElement,
    HTMLInputElement: MockHTMLInputElement,
    HTMLTextAreaElement: MockHTMLTextAreaElement,
    HTMLSelectElement: MockHTMLSelectElement,
  });

  try {
    const body = new MockHTMLElement();
    const input = new MockHTMLInputElement();
    const textarea = new MockHTMLTextAreaElement();
    const select = new MockHTMLSelectElement();

    // Primary: Ctrl+Space (works even inside inputs, rejects extra modifiers & IME)
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', target: body }), true);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', target: input }), true);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', metaKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', altKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', shiftKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', isComposing: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: true, code: 'Space', keyCode: 229, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ ctrlKey: false, code: 'Space', target: body }), false);

    // Secondary: '/' (code === 'Slash', blocked in inputs, with modifiers, and during IME)
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', target: body }), true);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: 'ฝ', code: 'Slash', target: body }), true);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', target: input }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', target: textarea }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', target: select }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', ctrlKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', metaKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', altKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', shiftKey: true, target: body }), false);
    assert.equal(shouldHandleProductSpotlightShortcut({ key: '/', code: 'Slash', isComposing: true, target: body }), false);

    // Ctrl+K / Cmd+K preserved (Thai layout friendly via code === 'KeyK')
    assert.equal(shouldHandleCommandPaletteShortcut({ ctrlKey: true, code: 'KeyK' }), true);
    assert.equal(shouldHandleCommandPaletteShortcut({ metaKey: true, key: 'า', code: 'KeyK' }), true);
    assert.equal(shouldHandleCommandPaletteShortcut({ ctrlKey: true, shiftKey: true, code: 'KeyK' }), false);
    assert.equal(shouldHandleCommandPaletteShortcut({ ctrlKey: true, altKey: true, code: 'KeyK' }), false);
    assert.equal(shouldHandleCommandPaletteShortcut({ ctrlKey: true, isComposing: true, code: 'KeyK' }), false);
  } finally {
    Object.assign(globalThis, {
      HTMLElement: prevHtmlElement,
      HTMLInputElement: prevHtmlInput,
      HTMLTextAreaElement: prevHtmlTextArea,
      HTMLSelectElement: prevHtmlSelect,
    });
  }
});


