import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dqggg.lotteryassistant.test',
  appName: '彩票助手 3.0 测试版',
  webDir: 'www',
  bundledWebRuntime: false,
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;
