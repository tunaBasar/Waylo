/* Jest stand-in for react-native-maps (HOTEL-MAP-CONTRACT): the native map cannot load in Jest. Picked up automatically
   because this folder sits next to node_modules. Views keep the props tests look at; MapView drops its own onPress. */
const React = require('react');
const { View } = require('react-native');

class MapView extends React.Component {
  fitToCoordinates() {}
  animateToRegion() {}
  animateCamera() {}
  componentDidMount() {
    if (this.props.onMapReady) this.props.onMapReady();
  }
  render() {
    const { children, style, testID, accessibilityLabel } = this.props;
    return React.createElement(View, { style, testID: testID ?? 'map-view', accessibilityLabel }, children);
  }
}

function Marker({ children, accessibilityLabel, onPress, testID }) {
  return React.createElement(View, { accessibilityLabel, accessibilityRole: 'button', onPress, testID: testID ?? 'map-marker' }, children);
}

module.exports = {
  __esModule: true,
  default: MapView,
  MapView,
  Marker,
  MapMarker: Marker,
  Callout: View,
  PROVIDER_DEFAULT: null,
  PROVIDER_GOOGLE: 'google',
  MAP_TYPES: { STANDARD: 'standard' },
};
