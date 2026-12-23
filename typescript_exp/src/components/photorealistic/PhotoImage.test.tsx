import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PhotoImage from './PhotoImage';

describe('PhotoImage', () => {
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

  it('renders a plain image when there is only one file', () => {
    const { container } = render(<PhotoImage src="/camera.png" alt="Camera" />);
    expect(container.firstElementChild?.tagName).toBe('IMG');
  });
});
