import fs from 'node:fs';

const gradlePath = 'android/app/build.gradle';
if (!fs.existsSync(gradlePath)) throw new Error('找不到 android/app/build.gradle；请先运行 npx cap add android。');

for (const key of ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
  if (!process.env[key]) throw new Error('缺少签名环境变量：' + key);
}

const versionCodeRaw = process.env.APP_VERSION_CODE || '304';
const versionCode = Number(versionCodeRaw);
const versionName = process.env.APP_VERSION_NAME || '3.0.4';
if (!/^\d+$/.test(versionCodeRaw) || !Number.isSafeInteger(versionCode) || versionCode < 1) {
  throw new Error('APP_VERSION_CODE 必须是正整数。');
}
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(versionName)) {
  throw new Error('APP_VERSION_NAME 格式无效，应类似 3.0.4。');
}

function codeMask(source) {
  const chars = source.split('');
  let state = 'code';
  let quote = '';
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i], n = source[i + 1];
    if (state === 'line') {
      if (c === '\n') state = 'code';
      else chars[i] = ' ';
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        chars[i] = chars[i + 1] = ' ';
        i += 1;
        state = 'code';
      } else if (c !== '\n') chars[i] = ' ';
      continue;
    }
    if (state === 'string') {
      if (c === '\\') {
        chars[i] = ' ';
        if (i + 1 < source.length) {
          if (source[i + 1] !== '\n') chars[i + 1] = ' ';
          i += 1;
        }
      } else if (c === quote) {
        chars[i] = ' ';
        state = 'code';
      } else if (c !== '\n') chars[i] = ' ';
      continue;
    }
    if (c === '/' && n === '/') {
      chars[i] = chars[i + 1] = ' ';
      i += 1;
      state = 'line';
    } else if (c === '/' && n === '*') {
      chars[i] = chars[i + 1] = ' ';
      i += 1;
      state = 'block';
    } else if (c === "'" || c === '"') {
      chars[i] = ' ';
      quote = c;
      state = 'string';
    }
  }
  return chars.join('');
}

function findBlock(source, name, from = 0, to = source.length) {
  const mask = codeMask(source);
  const pattern = new RegExp('\\b' + name + '\\s*\\{', 'g');
  const scope = mask.slice(from, to);
  let match;
  while ((match = pattern.exec(scope))) {
    const start = from + match.index;
    let depth = 0;
    for (let i = from; i < start; i += 1) {
      if (mask[i] === '{') depth += 1;
      else if (mask[i] === '}') depth -= 1;
    }
    if (depth !== 0) continue;
    const open = from + match.index + match[0].lastIndexOf('{');
    let nested = 0;
    for (let i = open; i < to; i += 1) {
      if (mask[i] === '{') nested += 1;
      else if (mask[i] === '}') {
        nested -= 1;
        if (nested === 0) return { start, open, close: i };
      }
    }
    throw new Error('配置块 ' + name + ' 的大括号不完整。');
  }
  return null;
}

function ensureBlock(source, parent, name) {
  if (findBlock(source, name, parent.open + 1, parent.close)) return source;
  return source.slice(0, parent.close) + '\n    ' + name + ' {\n    }\n' + source.slice(parent.close);
}

function updateBlock(source, parentName, childName, updater) {
  let parent = findBlock(source, parentName);
  if (!parent) throw new Error('找不到 ' + parentName + ' { } 配置块。');
  let child = findBlock(source, childName, parent.open + 1, parent.close);
  if (!child) {
    source = ensureBlock(source, parent, childName);
    parent = findBlock(source, parentName);
    child = findBlock(source, childName, parent.open + 1, parent.close);
  }
  const body = source.slice(child.open + 1, child.close);
  return source.slice(0, child.open + 1) + updater(body) + source.slice(child.close);
}

function setLine(body, key, value) {
  const pattern = new RegExp('^[ \\t]*' + key + '\\b[^\\r\\n]*(?:\\r?\\n|$)', 'gm');
  const cleaned = body.replace(pattern, '');
  const separator = cleaned.endsWith('\n') || cleaned.length === 0 ? '' : '\n';
  return cleaned + separator + '        ' + value + '\n';
}

let source = fs.readFileSync(gradlePath, 'utf8');
if (!findBlock(source, 'android')) throw new Error('无法识别 Capacitor Android 的 android { } 配置块。');

source = updateBlock(source, 'android', 'defaultConfig', body => {
  body = setLine(body, 'versionCode', 'versionCode ' + versionCode);
  body = setLine(body, 'versionName', 'versionName "' + versionName + '"');
  return body;
});

// Gradle evaluates Android DSL blocks in file order. If signingConfigs is absent,
// create it before buildTypes so signingConfigs.release exists when buildTypes is evaluated.
{
  const androidBlock = findBlock(source, 'android');
  if (!findBlock(source, 'signingConfigs', androidBlock.open + 1, androidBlock.close)) {
    const buildTypesBlock = findBlock(source, 'buildTypes', androidBlock.open + 1, androidBlock.close);
    const insertionPoint = buildTypesBlock ? buildTypesBlock.start : androidBlock.close;
    source = source.slice(0, insertionPoint) +
      '    signingConfigs {\\n    }\\n\\n' + source.slice(insertionPoint);
  }
}

source = updateBlock(source, 'android', 'signingConfigs', body => {
  let release = findBlock(body, 'release');
  if (!release) {
    return body + '\n        release {\n' +
      '            storeFile file("release.keystore")\n' +
      '            storeType "JKS"\n' +
      '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n' +
      '            keyAlias System.getenv("ANDROID_KEY_ALIAS")\n' +
      '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")\n' +
      '        }\n';
  }
  let next = body.slice(release.open + 1, release.close);
  next = setLine(next, 'storeFile', 'storeFile file("release.keystore")');
  next = setLine(next, 'storeType', 'storeType "JKS"');
  next = setLine(next, 'storePassword', 'storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")');
  next = setLine(next, 'keyAlias', 'keyAlias System.getenv("ANDROID_KEY_ALIAS")');
  next = setLine(next, 'keyPassword', 'keyPassword System.getenv("ANDROID_KEY_PASSWORD")');
  return body.slice(0, release.open + 1) + next + body.slice(release.close);
});

source = updateBlock(source, 'android', 'buildTypes', body => {
  const release = findBlock(body, 'release');
  if (!release) return body + '\n        release {\n            signingConfig signingConfigs.release\n        }\n';
  const releaseBody = body.slice(release.open + 1, release.close);
  const next = setLine(releaseBody, 'signingConfig', 'signingConfig signingConfigs.release');
  return body.slice(0, release.open + 1) + next + body.slice(release.close);
});

fs.writeFileSync(gradlePath, source);
console.log('Configured Android release ' + versionName + ' (' + versionCode + ') by updating existing Gradle blocks.');
console.log('Updated existing defaultConfig, signingConfigs.release and buildTypes.release blocks without duplicating them.');
