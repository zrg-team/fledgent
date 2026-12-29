import type { BitScene } from '../app/bitScene'

const ink = '#102B22'
const lime = '#D5FF67'
const shade = '#7CD7A3'
const mint = '#85F4C0'

/** The same transparent Bit on every surface. Only the sidebar supplies a scene. */
export function Bit({ scene }: { scene?: BitScene }) {
  const sleeping = scene === 'sleep'
  const wave = scene === 'wave' || scene === 'waiting'
  return (
    <svg
      className="bit"
      viewBox={scene ? '-16 -16 128 128' : '-2 -2 100 100'}
      aria-hidden="true"
      data-scene={scene}
    >
      <g className="bitBody">
        <g className="bitLimbs" fill={shade}>
          <path className="bitLeft" d="M2 45H18V65H2Z" />
          <path className="bitRight" d={wave ? 'M76 48H88V33H102V54H94V62H76Z' : 'M78 45H94V65H78Z'} />
          <path className="bitFeet" d="M21 71H38V91H21Z M58 71H75V91H58Z" />
        </g>
        <g className="bitHead" fill={lime}>
          <path
            className="bitSprout"
            d={
              sleeping
                ? 'M42 32V22H30V16H19V7H40V13H53V32Z'
                : 'M43 30V21H31V16H24V5H40V10H48V6H55V1H72V13H66V19H53V30Z'
            }
          />
          <path d="M19 26H77V33H84V68H77V76H19V68H12V33H19Z" />
          <g fill={ink} className="bitFace">
            {sleeping ? (
              <path d="M22 47H38V55H22Z M58 47H74V55H58Z M42 59H54V65H42Z" />
            ) : scene === 'weekend' ? (
              <path d="M16 38H80V49H75V56H56V49H51V45H45V49H40V56H21V49H16Z M40 62H56V68H40Z" />
            ) : (
              <g transform="translate(48 50) scale(1.04)">
                <path d="M-19 -16 -1 0 -19 16 -26 8 -16 0 -26 -8Z" />
                <path className="bitCursor" d="M4 4H26V14H4Z" />
              </g>
            )}
          </g>
        </g>
      </g>
      {scene && <BitProp scene={scene} />}
    </svg>
  )
}

/** Shared with project sprites, which keep their own bodies and expressions. */
export function BitProp({ scene }: { scene: BitScene }) {
  return (
    <g className="bitProp" fill={ink} color={lime}>
      <Prop scene={scene} />
    </g>
  )
}

/** Chunky shapes keep the cues readable at toolbar size, including with motion disabled. */
function Prop({ scene }: { scene: BitScene }) {
  switch (scene) {
    case 'working':
      return (
        <>
          <path d="M29 87H49L57 60H105L96 94H29Z" stroke="currentColor" strokeWidth="4" />
          <path fill={mint} d="M62 66H98L92 87H56Z" />
          <path d="M77 70L86 76 77 82 68 76Z" />
        </>
      )
    case 'waiting':
      return <path fill="currentColor" d="M78 0H103V18H95V24H86V13H94V8H86V11H78Z M86 28H95V36H86Z" />
    case 'thinking':
      return <path fill="currentColor" d="M3 7H14V18H3Z M-7 22H3V32H-7Z M-11 37H-3V45H-11Z" />
    case 'learning':
      return (
        <>
          <path fill="#A59CFF" stroke={ink} strokeWidth="5" d="M10 65L48 74 86 65V91L48 101 10 91Z" />
          <path d="M45 73H51V100H45Z" />
          <path fill="#FFF5D0" d="M15 68L45 75V81L15 74Z M81 68L51 75V81L81 74Z" />
        </>
      )
    case 'searching':
      return (
        <>
          <path stroke={ink} strokeWidth="10" d="M83 73L101 91" />
          <circle fill={mint} stroke={ink} strokeWidth="7" cx="74" cy="65" r="17" />
          <path fill={lime} d="M66 56H74V64H66Z" />
        </>
      )
    case 'testing':
      return (
        <>
          <path fill="#EFFFD9" stroke={ink} strokeWidth="6" d="M70 45H88V61L102 87V92H56V87L70 61Z" />
          <path fill="#6462BA" d="M71 71H87L95 87H63Z" />
          <circle fill="#6462BA" cx="94" cy="31" r="6" />
        </>
      )
    case 'multitasking':
      return <path stroke={ink} fill={mint} strokeWidth="6" d="M-5 14H19V36H-5Z M77 14H101V36H77Z" />
    case 'launch':
      return <path fill="currentColor" d="M24 96H34V105H24Z M43 90H53V109H43Z M62 96H72V105H62Z" />
    case 'done':
      return <path d="M70 16L81 27 103 2" fill="none" stroke="currentColor" strokeWidth="10" />
    case 'error':
      return (
        <>
          <circle cx="85" cy="16" r="20" fill="#FF946D" stroke={ink} strokeWidth="5" />
          <path d="M81 3H89V18H81Z M81 22H89V29H81Z" />
        </>
      )
    case 'sleep':
      return <path fill="currentColor" d="M69 1H99V8L82 21H99V28H69V21L86 8H69Z" />
    case 'wake':
      return (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          d="M-2 7L11 22 M-9 31L5 34 M98 7L85 22 M105 31L91 34"
        />
      )
    case 'lunch':
      return (
        <>
          <path
            stroke={ink}
            strokeWidth="6"
            fill="#FFF5D0"
            d="M54 62H91V85L84 92H61L54 85Z M91 67H103V81H91"
          />
          <path d="M62 69H83V76H62Z" />
        </>
      )
    case 'evening':
      return <path fill="currentColor" d="M94 -3A20 20 0 1 0 107 25Q78 28 94 -3Z" />
    case 'calendar':
      return (
        <>
          <path stroke={ink} strokeWidth="6" fill="#FFF5D0" d="M51 61H96V97H51Z" />
          <path fill="#FF946D" d="M54 64H93V73H54Z" />
          <path d="M60 79H69V88H60Z M78 79H87V88H78Z" />
        </>
      )
    case 'heart':
      return (
        <path fill="#E84966" stroke={ink} strokeWidth="4" d="M48 70L58 62H71V79L48 100 25 79V62H38Z" />
      )
    case 'party':
      return (
        <path
          fill="#8357B8"
          d="M1 3H10V12H1Z M-8 22H2V32H-8Z M84 4H95V15H84Z M96 26H106V36H96Z M46 -11H55V-2H46Z"
        />
      )
    case 'wave':
    case 'weekend':
    case 'idle':
      return null
  }
}
