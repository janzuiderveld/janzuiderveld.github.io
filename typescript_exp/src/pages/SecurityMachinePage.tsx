import ProjectPage from '../components/ProjectPage';
import { SECURITY_ALIGN_DEFAULT, SECURITY_HOVER_CLIP } from '../assets/security/align';
import scanner from '../assets/security/security_ascii_desktop.txt?raw';
import compactScanner from '../assets/security/security_ascii.txt?raw';
import description from '../assets/security/security_text.txt?raw';
import scannerPhoto from '../assets/security/pictures/security-bounded-space-white-web.jpg';
import scannerPhotoWebp from '../assets/security/pictures/security-bounded-space-white-web.webp';

export default function SecurityMachinePage() {
  return (
    <ProjectPage
      title="Security Machine"
      titleCalloutText="[[BOUNDED SPACE]](https://www.boundedspace.cn/exhibitions/45?lang=en)  /  Beijing, 2026"
      titleCalloutOffsetY={-12}
      bodyAnchorOffsetY={-8}
      text={description}
      asciiArt={scanner.trimEnd()}
      compactAsciiArt={compactScanner.trimEnd()}
      heroAnchorOffsetY={-10}
      photo={{
        src: scannerPhoto,
        webpSrc: scannerPhotoWebp,
        alt: 'Security Machine with a blue tray on the conveyor and a loudspeaker above the curtains. White-background edit of a photograph from BOUNDED SPACE.',
        // The cutout's white varies from 253 to 255. Blend it into the page.
        filter: 'brightness(1.01)',
        hoverClipPath: SECURITY_HOVER_CLIP,
        // Both drawings follow the same crop, from the horn down to the feet.
        contentInsets: {
          left: 42 / 1536, right: 42 / 1536,
          top: 32 / 1024, bottom: 6 / 1024
        }
      }}
      align={SECURITY_ALIGN_DEFAULT}
      photoAlignmentKey="security-bounded-space-white"
      photoObjectFit="contain"
      photoCenterOnEnter="always"
    />
  );
}
