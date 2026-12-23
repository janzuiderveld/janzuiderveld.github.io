import ProjectPage from '../components/ProjectPage';
import cameraAsciiArt from '../assets/camera/camera_ascii.txt?raw';
import cameraText from '../assets/camera/camera_text.txt?raw';
import { CAMERA_ALIGN_DEFAULT, CAMERA_SUBJECT } from '../assets/camera/align';
import cameraMainPhoto from '../assets/pictures/Camera_void (1).png';
import symposiumPhoto from '../assets/pictures/Symposium_Zuiderveld.jpg';
import vanLoonPhoto from '../assets/pictures/Zuiderveld_vanLoon-e1763546379515.jpg';

const VIMEO_CAMERA_SRC = 'https://player.vimeo.com/video/1070684213?autoplay=1&muted=0&loop=1&autopause=0&playsinline=1&title=0&byline=0&portrait=0&controls=1';
const CAMERA_VIDEO_SCROLL_PADDING_ROWS = 2;
const CAMERA_PHOTO_CONTENT_INSETS = {
  top: 0.151,
  right: 0,
  bottom: 0.063,
  left: 0
};

function CameraPage() {
  return (
    <ProjectPage
      title='Life on _'
      titleFontName='ascii'
      text={cameraText}
      asciiArt={cameraAsciiArt}
      photo={{
        src: cameraMainPhoto,
        alt: 'Camera installation',
        contentInsets: CAMERA_PHOTO_CONTENT_INSETS,
        subject: CAMERA_SUBJECT
      }}
      align={CAMERA_ALIGN_DEFAULT}
      photoVideos={[
        {
          kind: 'embed',
          embedSrc: VIMEO_CAMERA_SRC,
          alt: 'Life on _ video',
          position: 'above',
          heightRatio: 9 / 16,
          gap: 5
        }
      ]}
      photoImages={[
        {
          src: symposiumPhoto,
          alt: 'Symposium Zuiderveld',
          position: 'below',
          heightRatio: 1302 / 1920,
          gap: 7,
          objectFit: 'contain'
        },
        {
          src: vanLoonPhoto,
          alt: 'Zuiderveld vanLoon',
          position: 'below',
          heightRatio: 879 / 738,
          gap: 2,
          objectFit: 'contain'
        }
      ]}
      photoAlignmentKey='camera-main'
      photoCenterOnEnter={true}
      photoInitialScrollTargetId='hero-video-0'
      photoInitialScrollAlignment='start'
      photoInitialScrollPaddingRows={CAMERA_VIDEO_SCROLL_PADDING_ROWS}
    />
  );
}

export default CameraPage;
