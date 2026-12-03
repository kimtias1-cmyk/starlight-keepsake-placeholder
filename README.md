# 情侣家人播放照片合集网站

全屏纪念网页。点击空白处依次播放双爱心、相册 A、相册 B、三行回忆、双层照片环和信件。信写完后，再点击空白处就会聚回双爱心。按空格也可继续，按 Esc 可收回照片预览。

## 运行

需要 Node.js 18 或更高版本。项目无需安装依赖。

```sh
node scripts/serve.mjs
node scripts/check.mjs
```

电脑打开 `http://127.0.0.1:4173/`。部署时直接发布 `dist/`，项目使用相对路径，也可以部署在 GitHub Pages 项目子路径。

## 替换素材

把素材放到 `dist/assets/`，编辑 `dist/config.mjs`。路径相对于 `dist/`。

| 配置 | 填写方式 |
| --- | --- |
| `photos.a`、`photos.b` | 两组对象数组，每项包含 `src`、`reveal`、`color`、`alt`。建议素材裁成 10:13 竖版，页面用 `object-fit: cover` 居中裁切。两组数量可以不同，缺图会显示该项的色卡。 |
| `reveal` | 填入预览第二层图片路径。留空时取同组下一张。桌面悬停、手机在预览上轻点或滑动可显示第二层。 |
| `color` | 填 0 到 6，分别对应赤、橙、黄、绿、青、蓝、紫。 |
| `audio` | 将 `src` 改成标准 MP3、AAC/M4A 或 WAV；将 `lrc` 改成相应的 UTF-8 LRC。支持同一行的多个时间戳和 `[offset:毫秒]`。 |
| `letter` | 修改标题、段落数组、落款、插图和打字时间。 |
| `timer` | 用带明确时区的 ISO 8601 字符串填写 `reference`，用 `initialDays` 设置该时刻已经累计的天数。 |
| `background` | 可选填 MP4 文件和同色调封面。使用静音内联循环视频。 |

照片配置示例

```js
{
  src: './assets/memory-01.webp',
  reveal: './assets/memory-01-detail.webp',
  color: 0,
  alt: '第一次一起看海',
}
```

项目当前使用提供的张悬《宝贝 (in the night)》MP3，歌词时间轴按这一版音轨制作。更换歌曲或版本时，请同时替换 LRC。带时间戳的空行会清空歌词，用于前奏、间奏和尾奏。

音频频谱由播放器的 Web Audio AnalyserNode 提供，LRC 读取同一播放器的播放位置。音浪的立体柱阵参考 [yin-yizhen/sonic-topography](https://github.com/yin-yizhen/sonic-topography) 和提供的图片，采用独立的 WebGL 与 Canvas 实现。上游源码按 [Non-Commercial Learning License](https://github.com/yin-yizhen/sonic-topography/blob/master/LICENSE) 提供。悬停的双层揭示按附件的效果独立实现。
