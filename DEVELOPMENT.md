# 二次开发

## 先改一个地点

在 `data/guide.json` 搜索 `"id":"dorm12"`。修改对应 `name`、`note`、`tags` 即可更改标题、说明和搜索词。请保留稳定的 id。入口参数中的 `place` 使用同一 id。切换模式用 `mode=view|map|world` 和 `eye=first|third|bird`。

每个地点的 k 对应一个章节，f 是 100 Hz 原片时间基准。全景文件位于 `media/views/<k>/<六位补零的f>.webp`，采用 2∶1 等距柱状投影。缩略图位于 `media/thumbs/<id>.webp`。替换照片时一起核对北向参考 north 与初始朝向 az，移除定位元数据并处理个人信息。路线 track 为 gzip 后的 Base64，每 0.2 秒记录五个小端 Int32，依次为东、北、脚底高、镜头高和方向，除以 100 得米与度。

## 修改模型与导航

- `js/geometry.js` 读取模型和材质。坐标以米计，Three.js 用东、上、负北。模型分校园本体、街区、校门、连廊、教学区五层，对应 `model/visit`、`model/visit/street`、`assets/entry`、`assets/portico` 和 `assets/teaching`。每层 draw.json 记录块名、分级索引、量化尺度及偏移。draw.bin 经 gzip 压缩，带 delta 标志的文件由 restoreDelta 还原。
- `node tools/export.mjs` 输出 `editable/campus.glb`。在支持 EXT_texture_webp 的软件中按部件编辑。保留顶点色、纹理和静态建筑，网页动态水面、日照和着色器效果不随 GLB 导出。这个导出是单向的，替换整个 GLB 不会自动更新网页碰撞。
- 先运行 `node tools/export.mjs unpack` 解出 80 张贴图。修改 `editable/` 里的同名 WebP 后用 `node tools/export.mjs pack` 更新 `assets/maps.pack`。纹理图集应保持比例、排列与透明通道。可先备份原包。
- 教学区增量有独立的可编辑生成器 `tools/teaching_fronts.py`。可选 Python 依赖为 numpy、shapely>=2.1、trimesh、fonttools 和 brotli。请运行 `python tools/ground_levels.py` 统一重建。单独运行基础生成器会丢失新版首层与体育场。对应旧墙体切除在 `js/teaching.js`，台阶通行面和路径连接在 `js/teaching-walk.js`。更改台阶高度后同步调整这里的标高，重新检查双向步行。
- `js/movement.js` 读取多层行走网格，`js/paths.js` 读取路径图。对应 nav.bin、paths.bin 均为 gzip 数据。地面移动、飞行和输入分别看 `world.js`、`flight.js` 和 `controls.js`。调整镜头后要验证鸟瞰连续缩放、摇杆和转头同时操作、手指抬起、切换人称和降落。

## 首层、楼梯和体育场

在网页工程根目录执行以下命令。使用开发包已有的模型时，无需重新生成。

```sh
python tools/ground_levels.py
node tools/check.mjs
node tools/check-levels.mjs
```

- `tools/ground_levels.py` 先生成一教、二教、西侧连廊，再加入本次修改。输出 `assets/teaching/draw.json`、`draw.bin` 和 `js/ground-profile.js`。本地无压缩文件无需部署。
- `js/ground-cut.js` 按楼栋、位置和层高裁开旧的网格，保留未改立面。局部平面沿校园坐标旋转 7°。体育场坡道中心线由生成器同时写给通行层。增量碰撞和双向路径在 `js/ground-walk.js`。
- 第二项检查覆盖网格索引、纹理和站点。第三项检查从 12 栋到 114 处地点的双向路径，沿坡道中线和左右偏移线、池塘转角、庭院通道、服务路及 8、9 栋楼梯做 10 项往返测试，并在脚底上方 0.36、1.05、1.72 米处抽查建筑相交。
- 复核素材包括 0276 的 09:29–10:50 和 12:38–13:53，0277 的 02:06–02:22 和 03:42–04:30，0279 的 04:41–06:58 和 13:40–13:52，0281 的 00:00–01:15。链接见首页。离开镜头的房间、看不清的内侧场线和层高未做现场测量。

## 1.1 连续实景

- 网页运行时从同账号的影像仓库加载流媒体。每段实拍从 0 开始，25 帧/秒，轨迹为每秒 100 个时间单位。站点预览和缩略图内置，高清原图和视频按需联网加载。
- 入口在 `js/player.js` 和 `js/stream.js`。更换素材时同时更新内置预览、高清站点和视频，不然加载完后会出现不同画面。自建站点请将 assetRoot、sourceRoot 改成自己已获授权的静态资源地址，并允许跨域读取。直接双击 HTML 无法运行。
- assetRoot 下的 `panos/<k>/<补零6位的f>.jpg` 为站点图。`walk/<k>/` 提供流畅版。sourceRoot 下的 `desktop/<k>/`、`mobile/<k>/` 提供 4K、HD。每个视频目录包含 init.mp4、index.m3u8 和从 0000.m4s 开始的 4 秒分段，末段可能更短。调整编码时同步修改 codec 标识。
- 浏览器用 Media Source Extensions 排队加载，按视频解码时间更新视线和地图。仅支持原生 HLS 的设备走兼容播放路径。原片停录处默认停下，画质切换保持进度。网络受限时可以继续使用内置站点和三维地图。
- 网站展示校园导览影像，未打包现场录音、相机文件或测量资料。二次分发前应核对涉及人物、车辆与校园标志的使用权限。

### 下方近景

`ready.chapters[k].down` 存放镜头下方小块柔化的时间和位置。每 20 个时间单位一组，可有零至两块。数值依次为向下投影的平面坐标、半径及强度，均放大 1000 倍取整。播放器按时间插值，屏幕只处理小范围内的画面。更换视频请同步移除失效数据或重新标注。这是显示效果，公开媒体本身保留原画，不能作为匿名处理。
