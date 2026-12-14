import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dqggg.lotteryassistant.mobile',
  appName: '彩票助手 3.0',
  webDir: 'www',
  bundledWebRuntime: false,
  plugins: {
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
  },
};

export default config;
