import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UpcomingSevenDaysScreen } from './src/screens/UpcomingSevenDaysScreen';

export default function App() {
  return (
    <SafeAreaProvider>
      <UpcomingSevenDaysScreen />
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
