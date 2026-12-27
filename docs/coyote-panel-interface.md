# Puppy Live · 郊狼设备面板接口约定

Social.19 补充本机蓝牙状态查询。当前硬件能力包含附近设备扫描、按需读取电量、本机系统蓝牙连接状态观测、资料共享与撤销。面板使用本地 UI 和安全的数据接口，输出类操作暂未接入。

## 1. 已发布后端接口（兼容 Social.17）

请求使用现有 Puppy Live 账号会话。访问控制以服务端关系、关系版本和设备所有者为准。

| 方法 | 路径 | 行为 |
|---|---|---|
| GET | /api/tools/device/owner | 当前账号有权查看的成员及其共享设备 |
| GET | /api/tools/device/dog/{relation_id} | 当前关系下自己已共享的设备 |
| POST | /api/tools/device/dog/{relation_id} | share、reading、revoke；仅设备资料与电量 |
| DELETE | /api/tools/device/all/{device_id} | 本机解绑时撤销已有资料共享 |
| GET | /api/tools/device/panel | 当前版本的面板能力发现（仅状态与支持能力，无硬件指令） |
| POST | /api/tools/device/panel | 统一返回 501 NOT_IMPLEMENTED，无执行、无转发 |

设备记录字段：device_id（随机 UUID）、kind（dglab/trapped）、label、battery（0-100 整数或 null）、measured_at（毫秒时间戳或 null）、updated。主人侧记录另有 relation_id。设备 ID 是应用内设备卡片编号，不是蓝牙 MAC 或可远程访问设备的凭证。

POST share 需 consent=true；reading 仅已共享的记录允许更新；revoke 撤销当前关系共享。既有服务端要求有效会话、有效关系、关系版本一致及可见性，禁止越权。断开关系后隐藏共享数据。

## 2. 面板数据适配接口（本地客户端）

coyotePanelModel(card, ctx) 生成面板数据：
- label、deviceId：名称与卡片 ID。
- battery、measuredAt：真实已读取数据或 null。
- connectionState：本机 Android 系统观测到的 connected/disconnected/unknown；其他手机共享资料及权限不足时为 unknown，不向服务器上传。connected 仅在 connected 时为 true。电量读取仍使用临时蓝牙连接。
- channels.A / channels.B：current、limit，未提供硬件读数时为 null。
- shared：当前关系下是否存在资料共享。
- liveOutputAvailable：false。

coyotePreferences(ctx, id) / coyoteSavePreferences(ctx, id, prefs) 管理本地视觉波形选择（A/B 两个展示项的枚举字符串），按用户、当前身份、设备卡隔离。无真实时间、频率、电流或硬件数据写入；视觉图形不映射为设备指令。

## 3. 尚未接入的界面动作

实际输出启动、停止、清空、调整强度/上限、硬件波形选择与远程执行当前均未实现。UI 保留布局和可访问名称，控件 disabled；禁止将本地编辑值当作实际电流、硬件连接成功或运行中的反馈。

通用能力查询标准：每项能力包含 available、scope、reason。不可用能力 available=false、scope=none、reason=NOT_IMPLEMENTED；若未来应用获得真实状态，只能在接收可信状态且会话权限验证通过后显示。GET 返回 schema_version = 1 与 capabilities 字段；POST 只返回 HTTP 501 / {ok:false,code:"NOT_IMPLEMENTED"}，不解析或保存请求中的动作参数。当前没有输出执行、设备控制消息转发、BLE 写入或自动授权。

## 4. 验收

- 官方 App 启动仅在设备详情页；本机蓝牙状态依据系统观测，无法确认时显示蓝牙状态未知。
- 未读取的电量和通道数据显示“—”，缓存电量显示最后读取时间。
- 对比两个身份的设备卡与资料共享；账号切换、关系撤销不继承历史权限。
- A/B 视觉选择互不影响，配色和间距适配窄屏，返回时保持原设备页。
- 输出动作始终禁用，任何前端操作都不会向硬件、服务器发送输出指令。
