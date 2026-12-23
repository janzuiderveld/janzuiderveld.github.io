import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CameraPage from './CameraPage';

const projectPageSpy = vi.fn();

vi.mock('../components/ProjectPage', () => ({
  default: (props: unknown) => {
    projectPageSpy(props);
    return <div data-testid="project-page" />;
  }
}));

describe('CameraPage', () => {
  it('uses the shared ProjectPage structure with camera-specific photo gallery config', () => {
    render(<CameraPage />);

    expect(screen.getByTestId('project-page')).toBeInTheDocument();
    expect(projectPageSpy).toHaveBeenCalledTimes(1);

    const lastCall = projectPageSpy.mock.calls.at(-1)?.[0] as {
      title?: string;
      titleFontName?: string;
      align?: typeof CAMERA_ALIGN_DEFAULT;
      photo?: {
        src?: string;
        alt?: string;
        contentInsets?: {
          top: number;
          right: number;
          bottom: number;
          left: number;
        };
      };
      photoVideos?: unknown[];
      photoImages?: unknown[];
      photoLayoutAugmenter?: unknown;
      photoCenterOnEnter?: boolean;
      photoInitialScrollTargetId?: string;
      photoInitialScrollAlignment?: string;
      photoInitialScrollPaddingRows?: number;
    };

    expect(lastCall.title).toBe('Life on _');
    expect(lastCall.titleFontName).toBe('ascii');
    expect(lastCall.align).toEqual({
      offsetX: 0.5,
      offsetY: -3,
      scaleX: 1.1,
      scaleY: 1.1,
      stretchX: 0.98,
      stretchY: 0.9199999999999999
    });
    expect(lastCall.photo).toEqual(expect.objectContaining({
      src: expect.any(String),
      alt: 'Camera installation',
      contentInsets: {
        top: 0.151,
        right: 0,
        bottom: 0.063,
        left: 0
      }
    }));
    expect(lastCall.photoVideos).toEqual([
      expect.objectContaining({ kind: 'embed', embedSrc: expect.stringContaining('1070684213'), position: 'above', heightRatio: 9 / 16 })
    ]);
    expect(lastCall.photoImages).toEqual([
      expect.objectContaining({ src: expect.stringContaining('Symposium_Zuiderveld'), position: 'below', heightRatio: 1302 / 1920 }),
      expect.objectContaining({ src: expect.stringContaining('Zuiderveld_vanLoon'), position: 'below', heightRatio: 879 / 738 })
    ]);
    expect(lastCall.photoLayoutAugmenter).toBeUndefined();
    expect(lastCall.photoCenterOnEnter).toBe(true);
    expect(lastCall.photoInitialScrollTargetId).toBe('hero-video-0');
    expect(lastCall.photoInitialScrollAlignment).toBe('start');
    expect(lastCall.photoInitialScrollPaddingRows).toBe(2);
  });
});
