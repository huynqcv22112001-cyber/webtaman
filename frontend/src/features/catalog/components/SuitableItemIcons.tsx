export type SuitableItemIconId =
  | 'face-towel'
  | 'tshirt'
  | 'shorts'
  | 'kids-wear'
  | 'jeans'
  | 'dress-shirt'
  | 'skirt'
  | 'bath-towels'
  | 'sweater'
  | 'light-jacket'
  | 'thin-pillow'
  | 'thick-clothes'
  | 'bedding-stack'
  | 'winter-duvet'
  | 'puffer-jacket'
  | 'king-duvet'
  | 'bedding-set';

interface SuitableItemIconProps {
  id: SuitableItemIconId | string;
  className?: string;
}

/**
 * Clean pastel editorial vector illustrations for the 2x2 "Phù hợp đựng"
 * grid inside each Single Bag card, styled to match the soft tactile look of
 * the Tâm An homepage design.
 */
export function SuitableItemIcon({ id, className }: SuitableItemIconProps) {
  switch (id) {
    case 'face-towel':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="52" rx="19" ry="4" fill="#E3EAE5" />
          <path
            d="M14 35L30 24C31.5 23 33.4 23 34.9 23.9L49 32.5C50.4 33.4 51 35 51 36.7V41C51 43.2 49.2 45 47 45L32 51L16 43.5C14.8 42.9 14 41.7 14 40.3V35Z"
            fill="#B7D0BC"
          />
          <path
            d="M14 29.5L30 19.5C31.5 18.6 33.4 18.6 34.9 19.5L49.2 28C50.7 28.9 50.7 31 49.2 31.9L34 40.5C32.5 41.3 30.7 41.3 29.2 40.5L14 32.2C12.8 31.5 12.8 30.2 14 29.5Z"
            fill="#CEE2D2"
          />
          <path d="M18 35.5L31.5 42.5L47.5 34.5" stroke="#99B79F" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18 40L31.5 46.8L47.5 39" stroke="#8EAD94" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'tshirt':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="18" ry="3.8" fill="#E6EAE7" />
          <rect x="16" y="16" width="32" height="35" rx="4.5" fill="#F6F8F7" stroke="#CBD5CE" strokeWidth="1.8" />
          <path
            d="M25.5 16C26.5 20.5 29 22.5 32 22.5C35 22.5 37.5 20.5 38.5 16"
            fill="#DFE6E1"
            stroke="#BAC6BE"
            strokeWidth="1.5"
          />
          <path d="M22 28H42" stroke="#E4EAE6" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M16 44H48" stroke="#E1E7E3" strokeWidth="1.5" />
        </svg>
      );

    case 'shorts':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="18" ry="3.8" fill="#E3E7EA" />
          <path
            d="M17 16H47L51 47C51.2 48.5 50 49.8 48.5 49.8H35.5L32 37.5L28.5 49.8H15.5C14 49.8 12.8 48.5 13 47L17 16Z"
            fill="#2B3D5B"
          />
          <rect x="17" y="15" width="30" height="5.5" rx="2" fill="#21314B" />
          <path d="M30 20.5V27.5M34 20.5V26.5" stroke="#E8EDF2" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18.5 27.5C21 29.5 23 32 23 35" stroke="#42587D" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M45.5 27.5C43 29.5 41 32 41 35" stroke="#42587D" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'kids-wear':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="19" ry="3.8" fill="#EBE5DC" />
          {/* Little knitted top */}
          <path
            d="M18 19L11 26L15 31L19 27V38H39V27L43 31L47 26L40 19H34C33 21.5 31 22.5 29 22.5C27 22.5 25 21.5 24 19H18Z"
            fill="#EFE1CD"
            stroke="#D6C1A5"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Matching baby pants tucked right */}
          <path
            d="M36 33H51L53 50H46L43.5 41.5L41 50H34L36 33Z"
            fill="#DEC8AC"
            stroke="#C7AE8D"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="29" r="3" fill="#FFFFFF" fillOpacity="0.65" />
        </svg>
      );

    case 'jeans':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="17" ry="3.8" fill="#DFE5EC" />
          <g transform="rotate(-8 32 33)">
            <rect x="18" y="14" width="28" height="38" rx="4" fill="#46658E" />
            <rect x="18" y="14" width="28" height="7" rx="2.5" fill="#39557A" />
            <circle cx="32" cy="17.5" r="1.6" fill="#D5B27C" />
            <path d="M23 23.5C23 27 20.5 29 18 29.5" stroke="#7594BC" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M41 23.5C41 27 43.5 29 46 29.5" stroke="#7594BC" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M18 35H46" stroke="#365073" strokeWidth="1.5" />
            <path d="M18 42.5H46" stroke="#5A7BA6" strokeWidth="1.3" strokeDasharray="3 2" />
          </g>
        </svg>
      );

    case 'dress-shirt':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="18" ry="3.8" fill="#E3E8EC" />
          <rect x="16" y="16" width="32" height="35" rx="4" fill="#F8FAFC" stroke="#C5D0DA" strokeWidth="1.7" />
          <path d="M24 16L32 24.5L40 16" fill="#E9EFF5" stroke="#B6C4D1" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M24 16L26.5 25L32 23.5L37.5 25L40 16" fill="#FFFFFF" stroke="#BAC7D4" strokeWidth="1.4" strokeLinejoin="round" />
          <line x1="32" y1="24" x2="32" y2="51" stroke="#D5DFE8" strokeWidth="1.5" />
          <circle cx="32" cy="30" r="1.2" fill="#8C9DAE" />
          <circle cx="32" cy="37" r="1.2" fill="#8C9DAE" />
          <circle cx="32" cy="44" r="1.2" fill="#8C9DAE" />
          <rect x="36" y="29" width="7" height="7" rx="1.2" stroke="#D1DCE6" strokeWidth="1.2" />
        </svg>
      );

    case 'skirt':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="20" ry="3.8" fill="#F0E2E5" />
          <path
            d="M21 17H43L52 47.5C52.3 48.8 51.3 50 50 50H14C12.7 50 11.7 48.8 12 47.5L21 17Z"
            fill="#E79BA8"
          />
          <rect x="20.5" y="15" width="23" height="5" rx="2" fill="#D68190" />
          <path d="M26 20L21.5 50" stroke="#D27B8B" strokeWidth="1.6" />
          <path d="M32 20V50" stroke="#D27B8B" strokeWidth="1.6" />
          <path d="M38 20L42.5 50" stroke="#D27B8B" strokeWidth="1.6" />
          <path d="M29 20L27 50" stroke="#F4B6C1" strokeWidth="1.2" />
          <path d="M35 20L37 50" stroke="#F4B6C1" strokeWidth="1.2" />
        </svg>
      );

    case 'bath-towels':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="21" ry="4" fill="#EAE3D8" />
          {/* Bottom towel */}
          <rect x="12" y="38" width="40" height="11" rx="5" fill="#CDB497" />
          <path d="M16 43.5H48" stroke="#BC9F7E" strokeWidth="1.4" strokeLinecap="round" />
          {/* Middle towel */}
          <rect x="13" y="28" width="38" height="11" rx="5" fill="#DFC9AF" />
          <path d="M17 33.5H47" stroke="#CCAFA0" strokeWidth="1.3" strokeLinecap="round" />
          {/* Top towel */}
          <rect x="15" y="18" width="34" height="11" rx="5" fill="#EFE0CC" stroke="#DEC9AE" strokeWidth="1.2" />
          <path d="M19 23.5H45" stroke="#DEC9AE" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'sweater':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="19" ry="3.8" fill="#EAE2D8" />
          <path
            d="M21 15H43L52 24L49 48H43L42 29V49H22V29L21 48H15L12 24L21 15Z"
            fill="#E6CEB5"
            stroke="#CFB294"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M25.5 15C26.8 19.2 29.2 21 32 21C34.8 21 37.2 19.2 38.5 15" fill="#D5B89A" stroke="#C4A383" strokeWidth="1.4" />
          <rect x="22" y="45" width="20" height="4" rx="1.5" fill="#D6B99B" />
          <path d="M26 26V41M32 25V41M38 26V41" stroke="#D5B798" strokeWidth="1.3" strokeDasharray="2.5 2.5" strokeLinecap="round" />
        </svg>
      );

    case 'light-jacket':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="19" ry="3.8" fill="#E2E8DF" />
          <path
            d="M22 15H42L53 24L49 48H43L42 29V49H22V29L21 48H15L11 24L22 15Z"
            fill="#A6BE96"
            stroke="#8AA57A"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M26 14H38L36 20H28L26 14Z" fill="#8DA87D" />
          <line x1="32" y1="20" x2="32" y2="49" stroke="#769166" strokeWidth="1.8" />
          <path d="M24.5 36L28.5 39M39.5 36L35.5 39" stroke="#7F9970" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'thin-pillow':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="50" rx="22" ry="4.5" fill="#E3E8E5" />
          <path
            d="M11 25C11 22.5 13 20.5 15.5 20.8C26.5 22.2 37.5 22.2 48.5 20.8C51 20.5 53 22.5 53 25V42C53 44.5 51 46.5 48.5 46.2C37.5 44.8 26.5 44.8 15.5 46.2C13 46.5 11 44.5 11 42V25Z"
            fill="#F9FBFA"
            stroke="#C9D3CE"
            strokeWidth="1.8"
          />
          <path d="M16 26.5C26 28 38 28 48 26.5" stroke="#E4EBE7" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M16 40.5C26 39 38 39 48 40.5" stroke="#E0E7E3" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'thick-clothes':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="21" ry="4" fill="#E2E6E8" />
          <rect x="12" y="40" width="40" height="10" rx="4" fill="#3B495C" />
          <rect x="13" y="31" width="38" height="10" rx="4" fill="#6F8093" />
          <rect x="14" y="22" width="36" height="10" rx="4" fill="#C9C1B6" />
          <rect x="16" y="14" width="32" height="9" rx="3.5" fill="#ECE6DC" stroke="#D5CEC2" strokeWidth="1.2" />
        </svg>
      );

    case 'bedding-stack':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="22" ry="4" fill="#E3EAE4" />
          <rect x="11" y="37" width="42" height="12" rx="5.5" fill="#B6C6B9" />
          <rect x="12" y="26" width="40" height="12" rx="5.5" fill="#D5E0D6" />
          <rect x="14" y="16" width="36" height="11" rx="5" fill="#EAF0EA" stroke="#C8D6C9" strokeWidth="1.2" />
          <path d="M22 16V49M42 16V49" stroke="#9EB2A1" strokeWidth="1.3" strokeDasharray="3 3" />
        </svg>
      );

    case 'winter-duvet':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="22" ry="4" fill="#E2E6E9" />
          <rect x="11" y="36" width="42" height="14" rx="6.5" fill="#7D8790" />
          <rect x="12" y="23" width="40" height="14" rx="6.5" fill="#9AA3AC" />
          <rect x="14" y="14" width="36" height="11" rx="5.5" fill="#B5BDC5" />
          <path d="M18 29.5H46M18 43H46" stroke="#69727B" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'puffer-jacket':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="54" rx="19" ry="3.8" fill="#E0E4E7" />
          <path
            d="M22 14H42L53 23L50 48H43L42 29V50H22V29L21 48H14L11 23L22 14Z"
            fill="#2B323A"
            stroke="#1F252B"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="26" y="11.5" width="12" height="5" rx="2" fill="#3E4752" />
          <line x1="32" y1="16.5" x2="32" y2="50" stroke="#576270" strokeWidth="1.5" />
          <path d="M22 25H42M22 33H42M22 41H42" stroke="#424B56" strokeWidth="1.5" />
          <path d="M13 31H20M44 31H51M14 39H20M44 39H50" stroke="#424B56" strokeWidth="1.4" />
        </svg>
      );

    case 'king-duvet':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="22" ry="4.2" fill="#EAE3D7" />
          <rect x="10" y="34" width="44" height="16" rx="7.5" fill="#DFCEB7" />
          <rect x="12" y="21" width="40" height="16" rx="7.5" fill="#EFE2CE" />
          <rect x="15" y="13" width="34" height="12" rx="6" fill="#FAF2E4" stroke="#E2D2BC" strokeWidth="1.3" />
          <path d="M20 28.5H44M18 42H46" stroke="#CBB69B" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'bedding-set':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <ellipse cx="32" cy="53" rx="22" ry="4" fill="#E1EAE2" />
          {/* Two soft pillows behind */}
          <rect x="14" y="18" width="17" height="12" rx="4" fill="#D5E4D3" stroke="#B6CCB4" strokeWidth="1.3" />
          <rect x="33" y="18" width="17" height="12" rx="4" fill="#D5E4D3" stroke="#B6CCB4" strokeWidth="1.3" />
          {/* Folded sage comforter below */}
          <rect x="11" y="27" width="42" height="22" rx="6" fill="#9BB998" />
          <rect x="11" y="27" width="42" height="8" rx="4" fill="#B5CEB2" />
          <path d="M17 41H47" stroke="#85A582" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}
