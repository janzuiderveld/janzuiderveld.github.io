import ProjectPage from '../components/ProjectPage';
import projectAscii from '../assets/microwave/microwave_ascii.txt?raw';
import projectText from '../assets/microwave/microwave_text.txt?raw';
import projectPhoto from '../assets/microwave/pictures/microwave_placeholder-web.png';
import projectPhotoWebp from '../assets/microwave/pictures/microwave_placeholder-web.webp';
import projectVideo from '../assets/microwave/pictures/microwave_sample-web.mp4';
import { MICROWAVE_ALIGN_DEFAULT, MICROWAVE_SUBJECT } from '../assets/microwave/align';

const MICROWAVE_VIDEO_ANCHOR_NAME = 'hero-video-0';

function MicrowavePage() {
  return (
    <ProjectPage
      title='Microwave'
      text={projectText}
      asciiArt={projectAscii}
      photo={{ src: projectPhoto, webpSrc: projectPhotoWebp, alt: 'Microwave placeholder', subject: MICROWAVE_SUBJECT }}
      align={MICROWAVE_ALIGN_DEFAULT}
      photoVideos={[
        {
          kind: 'file',
          videoSrc: projectVideo,
          alt: 'Microwave video',
          position: 'above',
          heightRatio: 5 / 4,
          gap: 14,
          objectFit: 'contain',
          autoplay: true,
          controls: true,
          playsInline: true
        }
      ]}
      photoInitialScrollTargetId={MICROWAVE_VIDEO_ANCHOR_NAME}
      photoInitialScrollPaddingRows={5}
      photoCenterOnEnter
    />
  );
}

export default MicrowavePage;
