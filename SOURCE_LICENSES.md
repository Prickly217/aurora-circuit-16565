# 来源、权利及合规
本题的原始题目、起始工程、参考解、几何设计、界面、幽灵输入数据、测试与验证材料均为本订单单独创作。没有引用用户过往项目、第三方商业资产或受保护音乐；可选的非音乐音效由本地 Web Audio 原创代码实时合成，不包含第三方录音或音频素材；不存在有效凭证、真实生产数据或个人信息。

## 第三方组件
- PlayCanvas 2.25.0：官方 npm 包，MIT 协议。来源：https://www.npmjs.com/package/playcanvas/v/2.25.0 ，上游：https://github.com/playcanvas/engine 。完整原始 MIT 见 `licenses/PlayCanvas-MIT.txt`；安装后依赖文件保留原始声明。
- Playwright Core 1.58.2：测试用开发依赖，Apache-2.0，来源 https://www.npmjs.com/package/playwright-core/v/1.58.2 。不随运行时使用，不打包其第三方二进制。
- npm 锁文件固定免费依赖。其他间接依赖以 lockfile 和安装包所附许可证为准。截图使用公开 Chromium 在本地运行。

## 可授权范围
在权利人依法享有的范围内，新创作的本题内容采用 MIT 许可（见 LICENSE），允许复制、修改、分发、制作衍生品、训练AI模型、模型评测和改写加工，无需访问外部账号。第三方原始许可证和声明保持有效，不对超出其许可的权利作额外许诺。素材清单与SHA256见 assets_manifest.json；场景与车辆几何由各工程本地代码生成，ghost-input.json 为确定性模拟产生的输入轨迹。

## 视觉参考（仅设计原则）
- [Circuit Superstars 官方开发者访谈](https://collective.square-enix-games.com/en_GB/news/interview-original-fire-games-circuit-superstars) 与 [官方商店页面](https://store.steampowered.com/app/1097130/Circuit_Superstars/)：借鉴一般性道路、设施、地景分层与读图清晰原则。
- [Absolute Drift 官方网站](https://www.absolutedrift.com/)：参考通用的几何构成、视觉层级、明确主次色和车体辨识原则。
以上仅为公开设计参考链接，未下载、使用、复制任何截图、纹理、模型、录音、具体赛道布局、商标或其他素材。V5全部场景构件、磨痕弧段、景观、几何模型和音效仍为本题原创程序化实现，授权不变。

## V7 发行文件

- play.html 由 scripts/pack.mjs 将本题参考源文件与官方 playcanvas@2.25.0 的 build/playcanvas.min.js 合并为单页。文件内保留本题与 PlayCanvas 的 MIT 许可。原始 npm 来源及校验值见 package-lock.json。
- 参考成品车辆与场地几何位于 reference/arena.mjs，公路、看台、门牌和天空纹理由 reference/paint.mjs 在本机生成。原创控制器生成的 60 Hz 输入保存在 assets/ghost-input.json，两个子工程各带一份完全相同的副本。截图来自该题的本地浏览器实测。没有附带外部字体、音频、品牌模型或下载图片。
- 开发用 Playwright Core 授权及声明见 licenses/Playwright-Apache-2.0.txt 和 licenses/Playwright-NOTICE.txt。@types/webxr 0.5.24 的 MIT 许可见 licenses/WebXR-Types-MIT.txt，来源 https://www.npmjs.com/package/@types/webxr/v/0.5.24 。浏览器、类型库、测试工具及 node_modules 均不随包分发。

- 两个子工程的 track.mjs、赛道示意图 track-plan.svg、录制工具 scripts/record.mjs 及其生成的跑道版控制输入均为本题原创，采用根目录的 MIT 许可。

## V8 修订来源

近距跟车相机、车顶号牌几何、实体路肩及边界、高清纹理生成与原创非音乐引擎/换档/制动信号均为本题程序化创作，纳入 MIT 许可。无外部音频、受保护旋律、下载纹理或新第三方组件。保留已有 PlayCanvas、Playwright 和 WebXR 类型库许可证。V8 的基础赛道与物理、原始幽灵输入沿用本题 V7 原创版本。所有 V8 实测截图均由 Chromium 本机直接捕获，不含客户或用户个人资料。

## V9 修订来源
冲刺/冷却、简化惯性侧滑、额外两台独立预录输入、程序化排气与火星、颜色几何、可选音效、镜头、HUD 和测试全部为本题新增原创 MIT 许可内容；不使用第三方音频、模型、品牌或受保护音乐。入门及进阶输入由真实模型驱动记录，三个目录副本一致，标准输入沿用V8。第三方依赖的原版本及许可不变。

## V10 修订来源
动态榜单投影算法、原创矢量车缩略图、渐弱的程序火焰及引擎反馈、镜头变化、油门模型与测试均为本题新创作，采用 MIT 许可。原依赖版本、许可证、三档本地预录输入和赛道不变。无受保护音乐、外部素材、联网服务或私人信息。

## V11 修订来源
榜单4张320×180赛车渲染PNG由本题自创原始PlayCanvas GT几何、漆面、轮胎和车身渲染，采用MIT。脚本 scripts/render-cars.mjs 可复现，生成模块 car-portraits.mjs 内嵌同一PNG字节，离线使用不访问任何网络。回正、接触、火星、多层火焰、轮胎烟雾、原创建模机械碰撞/复位音效和测试均为新创作MIT内容；没有引用商业游戏资产、音乐、品牌或用户私人资料。

## V12 修订来源
完整四车结算页面、时间排序、实际世界接触点的程序化火花和闪光、轻微镜头位移及对应真实测试均为本题原创MIT内容。沿用原GT模型渲染图、原音效、原赛道和预录轨迹；无新第三方组件或受保护音乐。


## V13 修订来源
三条新录制轨迹由本题原创确定性控制器 `scripts/record.mjs` 在本题实际车辆物理上记录60Hz油门、制动、转向、爆发、漂移和边界接触开关。没有使用第三方车辆数据、真人数据或外部服务。录制、轨迹、程序化路缘金属护栏、各色非音频粒子和真实碰撞特效均为本题原创 MIT 内容，许可覆盖模型训练、评测与改写加工；PlayCanvas 等第三方依赖继续保留原许可证。
