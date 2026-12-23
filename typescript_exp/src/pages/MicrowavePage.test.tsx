import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MicrowavePage from './MicrowavePage';

const projectPageSpy = vi.fn();

vi.mock('../components/ProjectPage', () => ({
  default: (props: unknown) => {
    projectPageSpy(props);
    return <div data-testid="project-page" />;
  }
}));

describe('MicrowavePage', () => {
  it('configures the microwave page with a local video above the photo-mode hero image', () => {
    render(<MicrowavePage />);

    expect(screen.getByTestId('project-page')).toBeInTheDocument();
    expect(projectPageSpy).toHaveBeenCalledTimes(1);

    const lastCall = projectPageSpy.mock.calls.at(-1)?.[0] as {
      title?: string;
      photoCenterOnEnter?: boolean;
      photoInitialScrollTargetId?: string;
      photoLayoutAugmenter?: (layout: {
        rawBounds: Record<string, { minX: number; maxX: number; minY: number; maxY: number; fixed: boolean }>;
        paddedBounds: Record<string, { minX: number; maxX: number; minY: number; maxY: number; fixed: boolean }>;
      }) => {
        rawBounds: Record<string, { minX: number; maxX: number; minY: number; maxY: number; fixed: boolean }>;
        paddedBounds: Record<string, { minX: number; maxX: number; minY: number; maxY: number; fixed: boolean }>;
      };
      photoVideos?: Array<{
        kind: string;
        videoSrc?: string;
        position?: string;
        autoplay?: boolean;
      }>;
    };

    expect(lastCall.title).toBe('Microwave');
    expect(lastCall.photoVideos).toEqual([
      expect.objectContaining({
        kind: 'file',
        position: 'above',
        heightRatio: 5 / 4,
        videoSrc: expect.stringContaining('microwave_sample-web.mp4'),
        autoplay: true
      })
    ]);
    expect(lastCall.photoInitialScrollTargetId).toBe('hero-video-0');
    expect(lastCall.photoCenterOnEnter).toBe(true);
    expect(lastCall.photoLayoutAugmenter).toBeUndefined();
  });
});
