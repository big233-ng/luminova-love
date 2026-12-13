import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#1A0F2E' },
          headerTintColor: '#FFF6FA',
          contentStyle: { backgroundColor: '#120B22' },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Luminova Love', headerBackVisible: false }} />
        <Stack.Screen name="room/[id]" options={{ title: 'Our room' }} />
      </Stack>
    </>
  );
}
