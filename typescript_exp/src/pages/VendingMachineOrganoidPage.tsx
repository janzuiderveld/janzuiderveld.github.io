import ProjectPage from '../components/ProjectPage';
import vendingAscii from '../assets/vending/vending_ascii.txt?raw';
import vendingText from '../assets/vending/vending_text.txt?raw';
import vendingMachine from '../assets/vending/pictures/vending-white-max-web.jpg';
import vendingMachineWebp from '../assets/vending/pictures/vending-white-max-web.webp';
import vendingInstallation from '../assets/vending/pictures/conflux_installation_Gaiadrr.jpg';
import vendingVisitor from '../assets/vending/pictures/conflux_visitor_Gaiadrr-web.jpg';
import vendingVisitorWebp from '../assets/vending/pictures/conflux_visitor_Gaiadrr-web.webp';
import vendingKeypad from '../assets/vending/pictures/conflux_keypad_Gaiadrr-web.jpg';
import vendingKeypadWebp from '../assets/vending/pictures/conflux_keypad_Gaiadrr-web.webp';
import { VENDING_ALIGN_DEFAULT, VENDING_SUBJECT } from '../assets/vending/align';

const DISPLAY_TITLE = 'Vending Machine\nOrganoid';
const VIMEO_VENDING_SRC = 'https://player.vimeo.com/video/1179367379?badge=0&autopause=0&player_id=0&app_id=58479';
const VENDING_VIDEO_ANCHOR_NAME = 'hero-video-0';
// Match the 56 x 42 ASCII grid to the cabinet, excluding the source's white margins.
const VENDING_CONTENT_INSETS = {
  left: 118 / 2304,
  right: 118 / 2304,
  top: 472 / 3600,
  bottom: 549 / 3600
};

function VendingMachineOrganoidPage() {
  return (
    <ProjectPage
      title='Vending Machine Organoid'
      displayTitle={DISPLAY_TITLE}
      text={vendingText}
      asciiArt={vendingAscii.replace(/^\n+|\n+$/g, '')}
      photo={{ src: vendingMachine, webpSrc: vendingMachineWebp, alt: "Vending Machine Organoid on a white background — based on a photograph by Gaia D'Arrigo", contentInsets: VENDING_CONTENT_INSETS, subject: VENDING_SUBJECT }}
      align={VENDING_ALIGN_DEFAULT}
      photoAlignmentKey='vending-white-max'
      photoObjectFit='contain'
      photoVideos={[
        {
          kind: 'embed',
          embedSrc: VIMEO_VENDING_SRC,
          alt: 'Vending Machine Organoid video',
          position: 'above',
          heightRatio: 9 / 16,
          gap: 6
        }
      ]}
      photoImages={[
        {
          src: vendingInstallation,
          alt: "Vending Machine Organoid installation at Conflux — photo: Gaia D'Arrigo",
          position: 'below',
          heightRatio: 2 / 3,
          gap: 8,
          objectFit: 'contain'
        },
        {
          src: vendingVisitor,
          webpSrc: vendingVisitorWebp,
          alt: "Visitor interacting with Vending Machine Organoid at Conflux — photo: Gaia D'Arrigo",
          position: 'below',
          heightRatio: 1.5,
          gap: 8,
          objectFit: 'contain'
        },
        {
          src: vendingKeypad,
          webpSrc: vendingKeypadWebp,
          alt: "Keypad interaction with Vending Machine Organoid at Conflux — photo: Gaia D'Arrigo",
          position: 'below',
          heightRatio: 1.5,
          gap: 8,
          objectFit: 'contain'
        }
      ]}
      inlinePhotoLinkLabel='Video & Photos'
      heroAnchorOffsetY={-8}
      photoInitialScrollTargetId={VENDING_VIDEO_ANCHOR_NAME}
      photoInitialScrollAlignment='start'
      photoInitialScrollPaddingRows={5}
      photoCenterOnEnter={true}
    />
  );
}

export default VendingMachineOrganoidPage;
