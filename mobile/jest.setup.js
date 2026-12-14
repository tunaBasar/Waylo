jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('react-native-maps'); // manual mock in __mocks__/ (a factory requiring that file recursed into itself)
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
