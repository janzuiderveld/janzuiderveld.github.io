import ProjectPage from '../components/ProjectPage';
import { SECURITY_ALIGN_DEFAULT } from '../assets/security/align';
import scanner from '../assets/security/security_ascii.txt?raw';
import description from '../assets/security/security_text.txt?raw';
import cutaway from '../assets/security/pictures/security_cutaway.svg';

export default function SecurityMachinePage() {
  return (
    <ProjectPage
      title="Security Machine"
      titleCalloutText="[[BOUNDED SPACE]](https://www.boundedspace.cn/exhibitions/45?lang=en)  /  Beijing, 2026"
      titleCalloutOffsetY={-12}
      bodyAnchorOffsetY={-8}
      text={description}
      asciiArt={scanner.trimEnd()}
      heroAnchorOffsetY={-10}
      photo={{
        src: cutaway,
        alt: 'Cutaway drawing of Security Machine with a visitor seated in a luggage tray between the curtains.'
      }}
      align={SECURITY_ALIGN_DEFAULT}
      photoAlignmentKey="security-cutaway"
      photoObjectFit="contain"
      photoCenterOnEnter="always"
    />
  );
}
