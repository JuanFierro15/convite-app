import { TestBed } from '@angular/core/testing';
import { ToastController } from '@ionic/angular';
import { NoticeService } from './notice.service';

describe('NoticeService', () => {
  let service: NoticeService;
  let present: ReturnType<typeof vi.fn>;
  let create: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    present = vi.fn().mockResolvedValue(undefined);
    create = vi.fn().mockResolvedValue({ present });

    TestBed.configureTestingModule({
      providers: [{ provide: ToastController, useValue: { create } }],
    });
    service = TestBed.inject(NoticeService);
  });

  it('creates the toast with the defaults and without positionAnchor or cssClass keys, then presents it', async () => {
    await service.show('Texto', 'danger');

    expect(create).toHaveBeenCalledTimes(1);
    const config = create.mock.calls[0][0] as Record<string, unknown>;
    expect(config).toEqual({
      message: 'Texto',
      color: 'danger',
      duration: 3000,
      position: 'bottom',
    });
    expect(Object.keys(config)).not.toContain('positionAnchor');
    expect(Object.keys(config)).not.toContain('cssClass');
    expect(present).toHaveBeenCalledTimes(1);
  });

  it('passes duration, positionAnchor and cssClass as given', async () => {
    await service.show('Texto', 'success', {
      duration: 3500,
      positionAnchor: 'pie',
      cssClass: 'convite-toast-info',
    });

    expect(create).toHaveBeenCalledWith({
      message: 'Texto',
      color: 'success',
      duration: 3500,
      position: 'bottom',
      positionAnchor: 'pie',
      cssClass: 'convite-toast-info',
    });
    expect(present).toHaveBeenCalledTimes(1);
  });

  it('uses primary when no color is given', async () => {
    await service.show('Texto');

    expect(create).toHaveBeenCalledWith({
      message: 'Texto',
      color: 'primary',
      duration: 3000,
      position: 'bottom',
    });
  });

  it('does not present the toast before it is created', async () => {
    let resolveCreate: ((toast: { present: typeof present }) => void) | undefined;
    create.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const pending = service.show('Texto');
    await Promise.resolve();
    expect(present).not.toHaveBeenCalled();

    resolveCreate?.({ present });
    await pending;
    expect(present).toHaveBeenCalledTimes(1);
  });
});
