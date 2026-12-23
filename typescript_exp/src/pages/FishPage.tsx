import ProjectPage from '../components/ProjectPage';
import fishAscii from '../assets/fish/fish_ascii.txt?raw';
import fishText from '../assets/fish/fish_text.txt?raw';
import fishPhoto from '../assets/fish/pictures/fish_placeholder-web.png';
import fishPhotoWebp from '../assets/fish/pictures/fish_placeholder-web.webp';
import { FISH_ALIGN_DEFAULT, FISH_SUBJECT } from '../assets/fish/align';

const VIMEO_FISH_SRC = 'https://player.vimeo.com/video/1153081771?autoplay=1&muted=1&loop=1&autopause=0&playsinline=1&title=0&byline=0&portrait=0&controls=1';
const FISH_VIDEO_ANCHOR_NAME = 'hero-video-0';
const FISH_VIDEO_SCROLL_PADDING_ROWS = 3;
const FISH_PHOTO_CONTENT_INSETS = {
  top: 0.133,
  right: 0,
  bottom: 0.005,
  left: 0
};

function FishPage() {
  return (
    <ProjectPage
      title='This is not a fish'
      text={fishText}
      asciiArt={fishAscii}
      photo={{
        src: fishPhoto,
        webpSrc: fishPhotoWebp,
        alt: 'This is not a fish placeholder',
        contentInsets: FISH_PHOTO_CONTENT_INSETS,
        subject: FISH_SUBJECT
      }}
      align={FISH_ALIGN_DEFAULT}
      photoVideos={[
        {
          kind: 'embed',
          embedSrc: VIMEO_FISH_SRC,
          alt: 'This is not a fish video',
          position: 'above',
          heightRatio: 9 / 16,
          gap: 8
        }
      ]}
      photoInitialScrollTargetId={FISH_VIDEO_ANCHOR_NAME}
      photoInitialScrollAlignment='start'
      photoInitialScrollPaddingRows={FISH_VIDEO_SCROLL_PADDING_ROWS}
      photoCenterOnEnter
    />
  );
}

export default FishPage;
