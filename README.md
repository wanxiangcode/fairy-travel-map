# 童话旅行图鉴 · Fairy Atlas

一张童话风格的旅行地图。转动 3D 小星球挑一个国家或地区，进入手绘风的 2D 地图，浏览和搜索景点，把去过的地方“点亮”，它会根据你的足迹猜你还会喜欢哪里。

收录约 1200 处景点：

- **中国** 244 处（含 44 处小众宝藏）
- **美国** 201 处（含阿拉斯加和夏威夷）
- **世界其他地方** 750 处，小国家按大区合并：东北亚、东南亚、南亚、西亚·中亚、欧洲、俄罗斯、非洲、大洋洲、加拿大、墨西哥·中美、南美洲

## 怎么玩

- **选地方**：拖动星球转一转，有景点的地方上空有光环和招牌。点一下，飞过去穿过“传送门”就进入地图。左上角“回到星球”可以返回。
- **看景点**：滚轮或双指缩放。缩小时只显示必去地标，放大后会冒出更多景点；双圈标记是几个相邻景点合在一起，点开或放大就会散开。点标记打开景点卡片，有照片和简介。
- **找景点**：鼠标移到地图顶部会展开关键词（雪山、峡谷、古镇、海岛……），可以和文字搜索组合，比如「雪山 西藏」「峡谷 犹他」。美国和其他国家的景点也能搜英文名。
- **点亮足迹**：在景点卡片上点「我去过」。地图上会亮起金光，星球上出现金色光点，「我的足迹」里按地区列出。记录只保存在你自己的浏览器里。
- **猜你喜欢**：根据你点亮过的景点类型，推荐当前地图里你还没去过的地方，并写明推荐理由。

地址后加 `#CN`、`#US`、`#EU` 等可以直接打开对应地图。

## 在本地运行

纯静态网页，不需要安装依赖或构建，所有地图、字体和照片都在仓库里，离线也能用。需要 Python 3：

```powershell
git clone https://github.com/wanxiangcode/fairy-travel-map.git
cd fairy-travel-map
python tools/serve.py 5179
```

然后用浏览器打开 http://localhost:5179 。也可以用任何静态文件服务器托管这个目录。

## 部署

把整个目录原样放到任意静态网站托管（GitHub Pages、Netlify、Vercel、自己的 Nginx 等）即可。用 https 访问时，浏览器可以把它“安装为应用”在独立窗口里打开，第二次打开会从本地缓存加载。

## 用到的开源资源

| 资源 | 用途 | 许可 |
| --- | --- | --- |
| [D3](https://d3js.org) | 地图投影和绘制 | ISC |
| [globe.gl](https://github.com/vasturiano/globe.gl) | 3D 地球 | MIT |
| [站酷快乐体](https://fonts.google.com/specimen/ZCOOL+KuaiLe) | 标题字体 | SIL OFL 1.1 |
| [马善政楷书](https://fonts.google.com/specimen/Ma+Shan+Zheng) | 正文字体 | SIL OFL 1.1 |
| [Natural Earth](https://www.naturalearthdata.com) | 世界国界 | 公有领域 |
| [us-atlas](https://github.com/topojson/us-atlas) | 美国州界（源自美国人口普查局） | ISC |
| [阿里云 DataV.GeoAtlas](https://datav.aliyun.com/portal/school/atlas/area_selector) | 中国省级边界 | 按其使用条款 |
| [维基共享资源](https://commons.wikimedia.org) | 景点照片 | 各照片原作者的许可，多为 CC BY / CC BY-SA |
| [维基百科](https://www.wikipedia.org) | 景点坐标和词条链接 | CC BY-SA |

每张照片的作者和许可证都标在景点卡片左下角，并链接到原图。转载或公开发布时请保留这些署名。
