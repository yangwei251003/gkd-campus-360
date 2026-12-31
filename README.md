# 广科大校园漫游 · 广州校区

刚到校，想知道从宿舍到教学楼怎么走？打开地图找楼，切进第一人称走一遍，再用实拍全景记住门口和路口。手机和电脑都能直接打开，无需登录或安装应用。

**[打开校园漫游](https://yangwei251003.github.io/gkd-campus-360/)**　·　[全校鸟瞰](https://yangwei251003.github.io/gkd-campus-360/#mode=world&eye=bird)　·　[校园地图](https://yangwei251003.github.io/gkd-campus-360/#mode=map)　·　[下载两分钟飞越短片](https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/fpv-share.mp4)　·　[开发资源](https://github.com/yangwei251003/gkd-campus-360/releases/tag/v1.0.0)

[![广科大广州校区的三维鸟瞰，点击进入可交互的全校视图](screenshots/campus.jpg)](https://yangwei251003.github.io/gkd-campus-360/#mode=world&eye=bird)

**117 处实景全景**　·　**8 段拍摄路线**　·　**43 个建筑轮廓**　·　**114 个步行连通地点**

## 选一个地方出发

<table>
<tr><td width="32%" align="center"><a href="https://yangwei251003.github.io/gkd-campus-360/"><img src="screenshots/qr.png" alt="用手机扫码打开广科大校园漫游" width="162"></a><br>手机扫码体验</td>
<td>

**第一次来校**　[正门](https://yangwei251003.github.io/gkd-campus-360/#place=gate) → [骏马广场](https://yangwei251003.github.io/gkd-campus-360/#place=horse) → [一教正门](https://yangwei251003.github.io/gkd-campus-360/#place=t1gate&mode=world&eye=first)<br>
看看广场朝向，再走上台阶，找到一教的门厅。

**去图书馆**　[图书馆大台阶](https://yangwei251003.github.io/gkd-campus-360/#place=steps) → [服务大厅](https://yangwei251003.github.io/gkd-campus-360/#place=libdesk) → [中庭](https://yangwei251003.github.io/gkd-campus-360/#place=libcourt)<br>
拖动画面看四周，记住入口和馆内的相对位置。

**从宿舍去上课**　[12 栋宿舍侧门](https://yangwei251003.github.io/gkd-campus-360/#place=dorm12&mode=world&eye=third)<br>
点「去哪里」，搜索教学楼，再跟随路线。3 处天台机位通过地图直接进入。

</td></tr>
</table>

## 怎么操作

| 场景 | 电脑 | 手机 |
| --- | --- | --- |
| 全景 | 拖动环顾，滚轮缩放，↑ ↓ 换站 | 滑动环顾，捏合缩放，点箭头换站 |
| 地图 | 左键或中键拖动，滚轮缩放 | 单指平移，双指缩放 |
| 鸟瞰 | 左键旋转，按住滚轮平移，滚动缩放 | 单指旋转，双指平移或捏合 |
| 步行 | WASD 或方向键移动，左右键拖动环顾，1 / 2 切换人称 | 左手摇杆，右手转头，双指调视野或跟随距离 |
| 飞行 | G 起降，空格上升，Shift 下降，T 俯视 | 点起飞、升降、俯视或降落 |

<details><summary>查看手机界面</summary><img src="screenshots/phone.jpg" width="310" alt="手机竖屏的校园漫游界面"></details>

## 这张地图如何做成

沿着大疆 360° 相机的拍摄路线，选取路口、楼栋入口和室内机位制作全景。用影像估计建筑轮廓、标高与通行面，再将实景站点接到三维步行网络。一教正门的分段台阶、二教西侧及通往五教和六教的连廊都做了局部修复。

公开网页按需读取 WebP 全景和分块网格。点播放会自动切换站点。为了控制流量并保护隐私，网页不提供连续原片、现场谈话、全量点云或原始测绘资料。公开版与开发包使用相同的校园数据。实景图已降采样并对检测到的人脸、车辆等区域作模糊处理。

## 下载与二次开发

| 下载 | 用途 |
| --- | --- |
| [开发包](https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/campus-dev.zip) | 网页源码、站点、路线、贴图、模型以及本机启动工具 |
| [校园模型 GLB](https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/campus-glb.zip) | 直接导入支持 WebP 纹理的三维编辑器，575 个网格部件 |
| [飞越广科大 · 高清版](https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/fpv-1080p.mp4) | 1080p，30 帧/秒，19 段飞行和 42 处位置标注 |
| [同步音效与时间码](https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/fpv-sfx.zip) | 两分钟独立音效轨及 33 条动作时间码 |

解压后在 Windows 双击 `Start.cmd`，或在项目根目录运行以下命令。建议 Node.js 22 以上，也可用 Python 3 启动静态服务器。

```sh
node tools/serve.mjs
```

打开 [本机首页](http://127.0.0.1:8080/)。使用支持 WebGL 2 和 DecompressionStream 的现代浏览器。默认读取 `js/`，修改后刷新即可。校验资源用 `node tools/check.mjs`，导出模型用 `node tools/export.mjs`。部署到 GitHub Pages 前运行 `npm ci` 和 `npm run build`，本机带 `?packed=1` 可测试部署版。

[开发说明](DEVELOPMENT.md) · [更新记录](CHANGELOG.md) · [来源与素材使用范围](THIRD_PARTY.md) · [反馈问题](https://github.com/yangwei251003/gkd-campus-360/issues)

这是学生制作的非官方导览。建筑背面、遮挡处和部分楼层为估计值，实际通行以现场标识为准。反馈时请写明地点、设备与操作，不要上传未经处理的个人信息。自编代码采用 [MIT](LICENSE) 许可。学校标志、影像、模型、地图和第三方组件分别适用其原有权利及许可。
