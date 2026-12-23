import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PhotoImage from './PhotoImage';

describe('PhotoImage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('offers WebP first and keeps the fallback for browsers without it', () => {
    render(<PhotoImage src="/coffee.png" webpSrc="/coffee.webp" alt="Coffee" style={{ opacity: 1 }} />);
    const image = screen.getByAltText('Coffee');
    const source = image.parentElement?.querySelector('source');

    expect(image.parentElement?.tagName).toBe('PICTURE');
    expect(source).toHaveAttribute('type', 'image/webp');
    expect(source).toHaveAttribute('srcset', '/coffee.webp');
    expect(image).toHaveAttribute('src', '/coffee.png');
    expect(image).not.toHaveAttribute('webpsrc');
  });

  it('names the fallback only once the WebP source is in place, or Safari downloads both', () => {
    const parents: Array<string | undefined> = [];
    const setAttribute = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (this: Element, name, value) {
      if (this.tagName === 'IMG' && name === 'src') parents.push(this.parentElement?.tagName);
      setAttribute.call(this, name, value);
    });

    const { rerender } = render(<PhotoImage src="/coffee.png" webpSrc="/coffee.webp" alt="Coffee" />);
    rerender(<PhotoImage src="/copy.png" webpSrc="/copy.webp" alt="Copy" />);

    expect(parents).toEqual(['PICTURE', 'PICTURE']);
    expect(screen.getByAltText('Copy')).toHaveAttribute('src', '/copy.png');
  });

  it('drops the fallback on leaving, or Firefox downloads it while cleaning up', () => {
    const { unmount } = render(<PhotoImage src="/coffee.png" webpSrc="/coffee.webp" alt="Coffee" />);
    const image = screen.getByAltText('Coffee');
    unmount();
    expect(image).not.toHaveAttribute('src');
  });

  it('asks for photos ahead of the videos on the same page', () => {
    const warnings = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<><PhotoImage src="/copy.png" webpSrc="/copy.webp" alt="Both" /><PhotoImage src="/camera.png" alt="Plain" /></>);
    expect(screen.getByAltText('Both')).toHaveAttribute('fetchpriority', 'high');
    expect(screen.getByAltText('Plain')).toHaveAttribute('fetchpriority', 'high');
    expect(warnings).not.toHaveBeenCalled();
  });

  it('renders a plain image when there is only one file', () => {
    const { container } = render(<PhotoImage src="/camera.png" alt="Camera" />);
    expect(container.firstElementChild?.tagName).toBe('IMG');
  });
});
