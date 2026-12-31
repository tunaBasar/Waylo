import type { TextProps } from 'react-native';

/**
 * i5 sorun 8: one level-1 heading per screen (the screen title in AppHeader, SearchHeader, HomeHero, ExploreHeader).
 * Every other heading is level 2: native readers still list it as a heading, the web build renders <h2> instead of
 * another <h1>.
 */
export const subHeading = { accessibilityRole: 'header', 'aria-level': 2 } as unknown as Pick<TextProps, 'accessibilityRole'>;
