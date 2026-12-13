import fs from 'node:fs';

const gradlePath = 'android/app/build.gradle';
const stringsPath = 'android/app/src/main/res/values/strings.xml';
if (!fs.existsSync(gradlePath) || !fs.existsSync(stringsPath)) {
  throw new Error('找不到生成的 Android Gradle 或 strings.xml 文件。');
}

let gradle = fs.readFileSync(gradlePath, 'utf8');
const marker = 'buildTypes {';
const start = gradle.indexOf(marker);
if (start < 0) throw new Error('找不到 buildTypes 配置块。');
const open = gradle.indexOf('{', start);
let depth = 0, close = -1;
for (let i = open; i < gradle.length; i += 1) {
  if (gradle[i] === '{') depth += 1;
  else if (gradle[i] === '}') {
    depth -= 1;
    if (depth === 0) { close = i; break; }
  }
}
if (close < 0) throw new Error('buildTypes 配置块不完整。');
const body = gradle.slice(open + 1, close);
if (/debug\s*\{[^}]*applicationIdSuffix\s+["']\.realtime-test["']/.test(body)) {
  console.log('Realtime test applicationIdSuffix already configured.');
} else {
  const debugStart = body.search(/\bdebug\s*\{/);
  if (debugStart >= 0) {
    const brace = body.indexOf('{', debugStart);
    let d = 0, end = -1;
    for (let i = brace; i < body.length; i += 1) {
      if (body[i] === '{') d += 1;
      else if (body[i] === '}') {
        d -= 1;
        if (d === 0) { end = i; break; }
      }
    }
    if (end < 0) throw new Error('debug buildType 配置块不完整。');
    const debugBody = body.slice(brace + 1, end);
    const updated = debugBody
      .replace(/^\s*applicationIdSuffix\b[^\r\n]*(?:\r?\n|$)/gm, '')
      .replace(/^\s*versionNameSuffix\b[^\r\n]*(?:\r?\n|$)/gm, '');
    const suffix = updated.endsWith('\n') ? '' : '\n';
    const nextDebugBody = updated + suffix +
      '            applicationIdSuffix ".realtime-test"\n' +
      '            versionNameSuffix "-realtime-test"\n';
    const nextBody = body.slice(0, brace + 1) + nextDebugBody + body.slice(end);
    gradle = gradle.slice(0, open + 1) + nextBody + gradle.slice(close);
  } else {
    gradle = gradle.slice(0, close) +
      '\n        debug {\n' +
      '            applicationIdSuffix ".realtime-test"\n' +
      '            versionNameSuffix "-realtime-test"\n' +
      '        }\n' + gradle.slice(close);
  }
  fs.writeFileSync(gradlePath, gradle);
}

let strings = fs.readFileSync(stringsPath, 'utf8');
if (!/<string name="app_name">/.test(strings)) throw new Error('strings.xml 中找不到 app_name。');
strings = strings.replace(/(<string name="app_name">)[\s\S]*?(<\/string>)/,
  '$1彩票助手 3.0 实时测试版$2');
fs.writeFileSync(stringsPath, strings);
console.log('Configured isolated test APK: applicationId suffix .realtime-test; visible app name marked as test.');
