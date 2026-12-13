import fs from 'node:fs';

const gradlePath = 'android/app/build.gradle';
if (!fs.existsSync(gradlePath)) {
  throw new Error('找不到 android/app/build.gradle；请先运行 npx cap add android。');
}

const required = ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`缺少签名环境变量：${key}`);
}

const source = fs.readFileSync(gradlePath, 'utf8');
const androidMatch = /\bandroid\s*\{/m.exec(source);
if (!androidMatch) throw new Error('无法识别 Capacitor Android 的 android { } 配置块。');

const openIndex = source.indexOf('{', androidMatch.index);
let depth = 0;
let closeIndex = -1;
for (let i = openIndex; i < source.length; i += 1) {
  if (source[i] === '{') depth += 1;
  else if (source[i] === '}') {
    depth -= 1;
    if (depth === 0) { closeIndex = i; break; }
  }
}
if (closeIndex < 0) throw new Error('android { } 配置块括号不完整。');

const versionCodeRaw = process.env.APP_VERSION_CODE || '304';
const versionCode = Number(versionCodeRaw);
const versionName = process.env.APP_VERSION_NAME || '3.0.4';
if (!/^\d+$/.test(versionCodeRaw) || !Number.isSafeInteger(versionCode) || versionCode < 1) {
  throw new Error('APP_VERSION_CODE 必须是正整数。');
}
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(versionName)) {
  throw new Error('APP_VERSION_NAME 格式无效，应类似 3.0.4。');
}

const releaseConfig = `
    defaultConfig {
        versionCode ${versionCode}
        versionName "${versionName}"
    }

    signingConfigs {
        release {
            storeFile file("release.keystore")
            storeType "JKS"
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }

    buildTypes {
        release {
            signingConfig signingConfigs.release
        }
    }
`;

const updated = source.slice(0, closeIndex) + releaseConfig + source.slice(closeIndex);
fs.writeFileSync(gradlePath, updated);
console.log(`Configured signed Android release ${versionName} (${versionCode}).`);
