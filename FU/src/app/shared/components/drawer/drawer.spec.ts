import { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { DrawerComponent } from './drawer';

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

function press(key: string, shiftKey = false): void {
  document.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      shiftKey,
      bubbles: true,
      cancelable: true
    })
  );
}

function makeVisible(panel: HTMLElement): void {
  for (const element of panel.querySelectorAll<HTMLElement>('button, [tabindex]')) {
    Object.defineProperty(element, 'offsetWidth', { value: 10, configurable: true });
    Object.defineProperty(element, 'offsetHeight', { value: 10, configurable: true });
  }
}

describe('drawer modal behavior', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [DrawerComponent] }).compileComponents();
  });

  afterEach(() => {
    document.body.style.overflow = '';
    TestBed.resetTestingModule();
  });

  function createDrawer(title: string): ComponentFixture<DrawerComponent> {
    const fixture = TestBed.createComponent(DrawerComponent);
    fixture.componentRef.setInput('title', title);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    return fixture;
  }

  function closeOnDismiss(fixture: ComponentFixture<DrawerComponent>): void {
    fixture.componentInstance.closed.subscribe(() => {
      fixture.componentRef.setInput('open', false);
      fixture.detectChanges();
    });
  }

  it('routes Escape to the top-most drawer only and releases scroll lock last', async () => {
    const first = createDrawer('First');
    const second = createDrawer('Second');
    closeOnDismiss(first);
    closeOnDismiss(second);
    await settle();

    expect(document.body.style.overflow).toBe('hidden');

    press('Escape');
    await settle();
    expect(second.componentInstance.open).toBe(false);
    expect(first.componentInstance.open).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    press('Escape');
    await settle();
    expect(first.componentInstance.open).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('traps Tab inside the open drawer', async () => {
    const fixture = createDrawer('Focus trap');
    await settle();

    const panel = fixture.nativeElement.querySelector('.drawer') as HTMLElement;
    makeVisible(panel);
    const buttons = [...panel.querySelectorAll('button')];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];

    last.focus();
    press('Tab');
    expect(document.activeElement).toBe(first);

    first.focus();
    press('Tab', true);
    expect(document.activeElement).toBe(last);
  });

  it('restores focus to the opener when it closes', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open drawer';
    document.body.appendChild(opener);
    opener.focus();

    const fixture = createDrawer('Restore focus');
    closeOnDismiss(fixture);
    await settle();

    press('Escape');
    await settle();

    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('installs a single shared keydown listener for all open drawers', () => {
    const addListener = vi.spyOn(document, 'addEventListener');

    createDrawer('First');
    createDrawer('Second');

    const keydownListeners = addListener.mock.calls.filter(
      ([type, , capture]) => type === 'keydown' && capture === true
    );
    expect(keydownListeners).toHaveLength(1);

    addListener.mockRestore();
  });
});
