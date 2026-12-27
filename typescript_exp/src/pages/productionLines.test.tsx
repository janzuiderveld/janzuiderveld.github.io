import { cleanup, render, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import productionLines from '../assets/production-lines.json';
import { BLOB_REACH_ROWS } from '../components/ascii-art2/constants';
import { calculateTextBoundsAndLinks } from '../components/ascii-art2/hooks/useTextPositioning/calculateBounds';
import type { TextContentItem, TextPositionCache } from '../components/ascii-art2/types';
import BiodieseLLMPage from './BiodieseLLMPage';
import CameraPage from './CameraPage';
import CoffeeMachinePage from './CoffeeMachinePage';
import ConversationsBeyondTheOrdinaryPage from './ConversationsBeyondTheOrdinaryPage';
import CopyMachinePage from './CopyMachinePage';
import FishPage from './FishPage';
import MicrowavePage from './MicrowavePage';
import PersonalAudioGuidePage from './PersonalAudioGuidePage';
import SecurityMachinePage from './SecurityMachinePage';
import ShedrickPage from './ShedrickPage';
import VendingMachineOrganoidPage from './VendingMachineOrganoidPage';

const scene = vi.fn();
vi.mock('../components/photorealistic/PhotoModeScene', () => ({
  default: (props: unknown) => {
    scene(props);
    return null;
  }
}));

const blobsOf = async (Page: ComponentType) => {
  render(<MemoryRouter><Page /></MemoryRouter>);
  await waitFor(() => expect(scene).toHaveBeenCalled());
  return scene.mock.calls.at(-1)![0].textContent as TextContentItem[];
};

// First and last row with a visible character, for every blob on a page of this many characters.
const placesOf = (blobs: TextContentItem[], cols: number, rows: number) => {
  const cache: TextPositionCache = {};
  const order = Object.fromEntries(blobs.map(({ name }, index) => [name!, index]));
  const placed = new Set<number>();
  const bounds = {};
  blobs.forEach((_, index) => calculateTextBoundsAndLinks(index, blobs, order, placed, cache, bounds, [], cols, rows));
  return Object.fromEntries(blobs.map(({ name, text }) => {
    const visible = cache[`${name}-${text}`].map(({ y }) => y);
    return [name!, { first: Math.min(...visible), last: Math.max(...visible) }];
  }));
};

describe('the lines for curators', () => {
  afterEach(() => {
    cleanup();
    scene.mockReset();
    vi.unstubAllGlobals();
  });

  const listed: [string, ComponentType][] = [
    ['Coffee Machine', CoffeeMachinePage], ['Copy Machine', CopyMachinePage], ['Microwave', MicrowavePage], ['Life on _', CameraPage],
    ['Security Machine', SecurityMachinePage], ['Personal Audio Guide', PersonalAudioGuidePage],
    ['Vending Machine Organoid', VendingMachineOrganoidPage], ['B10d13$3L-LLM', BiodieseLLMPage]
  ];

  it('belong to these eight works', () => {
    expect(Object.keys(productionLines.works).sort()).toEqual(listed.map(([title]) => title).sort());
  });

  it.each(listed)('have a blob of their own on the page of %s, apart from its text', async (title, Page) => {
    const line = (productionLines.works as Record<string, string>)[title];
    const blobs = await blobsOf(Page);
    expect(blobs.find(({ name }) => name === 'production')!.text)
      .toBe(`${line}\n\n${productionLines.request} [[studio@warana.xyz]](mailto:studio@warana.xyz)`);
    expect(blobs.find(({ name }) => name === 'text')!.text).not.toContain(productionLines.request);
  });

  // Some pictures end in up to nine rows of spaces, which would push the line away from them.
  it.each(listed.flatMap(([title, Page]) => [[title, 'a large screen', Page, 164, 55], [title, 'a phone', Page, 72, 93]] as const))(
    'stand 18 rows below the picture of %s on %s, and the white around the two does not touch', async (_, screen, Page, cols, rows) => {
      const listeners = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
      vi.stubGlobal('matchMedia', () => ({ matches: screen === 'a phone', ...listeners }));
      const { hero, production, ...others } = placesOf(await blobsOf(Page), cols, rows);
      expect(production.first - hero.last - 1).toBe(18);
      expect(18).toBeGreaterThan(2 * BLOB_REACH_ROWS);
      for (const { last } of Object.values(others)) expect(last).toBeLessThan(hero.last);
    });

  it.each(Object.entries(productionLines.works))('keep every number and its unit on one row for %s', (_, line) => {
    expect(line).toMatch(/\d\u00a0/);
    expect(line).not.toMatch(/\d (×|cm|m|kg|A|days?)(?![a-z])/);
  });

  it.each<[string, ComponentType]>([
    ['This is not a fish', FishPage], ['Conversations Beyond the Ordinary', ConversationsBeyondTheOrdinaryPage], ['Shedrick', ShedrickPage]
  ])('are not on %s, which has no production sheet', async (_, Page) => {
    expect(JSON.stringify(await blobsOf(Page))).not.toContain(productionLines.request);
  });
});
