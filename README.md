# 童话旅行图鉴 · Fairy Atlas

童话/幻想风格的旅行地图：先转动 3D 小星球选国家，进入 2D 手绘风国家地图，浏览、搜索景点，点亮去过的地方，再根据足迹“猜你喜欢”。目前收录**中国**（244 处，含 44 处小众宝藏）、**美国**（201 处），以及按大区合并的**世界其他地方**（750 处）：东北亚、东南亚、南亚、西亚·中亚、欧洲、俄罗斯、非洲、大洋洲、加拿大、墨西哥·中美、南美洲。

## 运行

纯静态页面，无需构建；所有依赖、字体、地图和照片都在本地，不依赖外网。

```powershell
python tools/serve.py 5179
```

然后打开 http://localhost:5179 （`#CN` / `#US` / `#EU` 等直接进对应国家或大区）。`serve.py` 会禁止浏览器缓存，改完代码刷新就生效。地址后加 `?debug` 会在控制台暴露 `__fairy.map.bench(k)`，测一帧地图绘制耗时。

## 功能

| 功能 | 做法 |
| --- | --- |
| 3D 地球 | globe.gl，糖果色国家，悬停抬起、点击飞近后经“传送门”转场到 2D 地图；有景点的国家上空有光环和招牌；小国家按大区合并，悬停时整个大区一起高亮，点任一国家都进入这个大区的地图 |
| 2D 国家地图 | Canvas 绘制省/州，相邻区域自动错开配色，手绘抖动边界、纸张颗粒、海浪纹、罗盘和海里的小动物；美国用阿尔伯斯投影，阿拉斯加和夏威夷画在本土左边的虚线框里；大区地图用以大区为中心的等积方位投影，区外的陆地画成浅灰底 |
| 缩放分级 | 等级 1（必去地标）一直显示；放大到 2 倍出现等级 2，4 倍出现等级 3；标记互相避让 |
| 景区合并 | `GROUPS` 里的景点（如西湖+灵隐寺+雷峰塔、黄石的五个景点）缩小时合成一个双圈标记，点击或放大后散开 |
| 真实照片 | 每个景点一张维基百科/维基共享资源照片，卡片上标注作者和许可证；中国景点查中文维基，其他地方查英文维基 |
| 关键词检索 | “自然”“文化”两个大类 + 30 个细分标签（每个国家只显示用得到的），可与文字搜索组合（如「雪山 西藏」「峡谷 犹他」），美国景点也能搜英文名。关键词平时收在顶部的小标签里，鼠标移近才展开 |
| 城市和干线 | 地图上浅浅标出主要城市，以及连接它们的高铁 / 主干道通道（只挑主要线路，保持稀疏），方便判断景点离哪个大城市近、怎么过去 |
| 点亮 | 景点卡片上「我去过」，保存在浏览器 localStorage；地图上金光闪烁，省/州描金边，星球上出现金色光点；「我的足迹」按国家、省/州分组 |
| 猜你喜欢 | 把所有国家点亮景点的标签累加成口味画像，给当前国家没去过的景点打分（在中国爱雪山，到美国也推雪山），每省/州最多 2 个，并写明理由 |

## 性能

- 启动只加载星球需要的数据；星球转起来后，空闲时把中国、美国地图的投影和路径提前算好，点进去即开。
- 2D 地图用 Canvas 画（每帧约 2–4ms），手绘抖动在建图时一次算进路径，不再用每帧重算的 SVG 噪声滤镜；屏幕外的省份不画。
- 标记只在状态变化时才改样式，出现动画用 Web Animations，不强制重排；金光、云朵只动 transform/opacity，交给 GPU 合成。
- 星球在高分屏上按 1.5 倍渲染；星空 30fps，离开星球页就停。
- `sw.js` + `manifest.webmanifest`：部署到 https 后可“安装为应用”（独立窗口），第二次打开时字体、星球引擎、照片都从本地缓存读取。

## 目录

```
index.html              页面（含加载页）
css/style.css           样式
js/data.js              关键词表 + 各国景点汇总
js/regions.js           世界大区：成员国、中心、视野范围、星球招牌位置、配色、中文国名
js/cities.js            地图上标注的主要城市 + 城市之间的干线（LINKS）
js/countries/cn.js      中国景点（坐标、等级、关键词、介绍、维基词条、合并分组）
js/countries/us.js      美国景点
js/countries/ea.js …    各大区景点（第三列是国家代码，如 JP、FR）
js/map.js               2D 地图：绘制、缩放分级、合并、避让、镜头飞行
js/globe.js             3D 地球
js/search.js            检索打分和推荐
js/store.js             点亮状态
js/main.js              界面串联、各国投影设置
data/china.json         中国省级边界（阿里云 DataV）
data/usa.json           美国州界（us-atlas / 美国人口普查局，已精简）
data/world.json         世界国家边界（Natural Earth 1:110m，已精简）
data/regions/*.json     各大区国界（Natural Earth 1:50m，tools/build-regions.mjs 生成）
data/photos.json        照片署名信息
photos/                 照片（最宽 960px）和 thumb/ 缩略图
vendor/                 d3、globe.gl、站酷快乐体、马善政楷书
sw.js, manifest.webmanifest, icons/   离线缓存和“安装为应用”
tools/                  抓照片、压缩照片、本地服务脚本
```

## 加景点

1. 在 `js/countries/cn.js` 或 `us.js` 的 `RAW` 里加一行：`[id, 名称, 省份/州, 经度, 纬度, 等级, '关键词 空格分隔', 介绍, 维基词条, 分组(可选)]`。关键词只能用 `js/data.js` 里 `TAGS` 的词；省/州名要和地图数据里的一致（中国去掉“省/市/自治区”，美国见 `data/usa.json`）。
2. 抓照片并压缩：
   ```powershell
   node tools/fetch-photos.mjs
   python tools/make-thumbs.py
   ```
   照片不满意：在 `tools/fetch-photos.mjs` 的 `OVERRIDE` 里给这个景点写个英文搜索词，再 `node tools/fetch-photos.mjs --only=景点id`。
3. 核对坐标：`node tools/fetch-photos.mjs --coords` 会把和维基词条坐标相差 25km 以上的景点列出来。

大区景点加在对应的 `js/countries/<大区>.js` 里，第三列写国家代码（必须是 `js/regions.js` 里这个大区的成员）。改了大区成员或范围后，用 `node tools/build-regions.mjs <Natural Earth 1:50m admin0 GeoJSON> <含 topojson 的 node_modules>` 重新生成 `data/regions/`。

加新国家：在 `js/countries/` 加一个文件，在 `js/data.js` 的 `COUNTRIES` 和 `js/main.js` 的 `MAPCFG` 里各登记一行，再准备一份省/州边界的 GeoJSON。

## 照片版权

照片来自维基共享资源，各自遵循原作者的许可证（多为 CC BY / CC BY-SA），详情卡左下角有作者和原图链接。公开发布时请保留这些署名。
