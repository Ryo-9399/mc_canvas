import { use, expect } from "chai";
import { matchSnapshot } from "chai-karma-snapshot";
import randomString from "../helpers/random-string";
import { LoopNoop } from "../helpers/loop";
import { sleep } from "../helpers/sleep";

// Instruct chai to use matchSnapshot plugin.
use(matchSnapshot);

describe("custom enemy parts", () => {
	it("loads string IDs and native enemy codes from an advanced map", () => {
		const div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		const game = new CanvasMasao.Game({}, div.id, {
			"custom-loop": LoopNoop,
			"advanced-map": {
				stages: [{
					size: { x: 20, y: 15 },
					layers: [{ type: "main", map: [["custom", 5300, "100"]] }]
				}],
				customParts: {
					custom: { extends: 5300, properties: { period: 3 } },
					"100": { extends: "custom", properties: { period: 4 } }
				}
			}
		});
		try {
			game.__st = -100;
			game.__loop();
			const mp = game.__mc.mp;
			mp.mapsMakeStageData(101);
			expect(mp.co_t).to.have.length(3);
			expect(mp.co_t.map(enemy => enemy.c2)).to.deep.equal([300, 300, 300]);
			expect(mp.co_t.map(enemy => enemy.x)).to.deep.equal([32, 64, 96]);
			for (const enemy of mp.co_t) {
				expect(enemy.c).to.equal(10);
				expect(enemy.controller).to.be.a("function");
				enemy.c = 300;
				enemy.c1 = 4;
				enemy.controller(enemy, { ana_kazu: 0, co_j: { x: 0, y: 0 } });
			}
			expect(mp.co_t.map(enemy => enemy.c1)).to.deep.equal([0, 5, 0]);

			mp.tSet(200, 300, 1191, 100);
			expect(mp.co_t[3].c2).to.equal(1190);
			expect(mp.co_t[3].c3).to.equal(136);
			expect(mp.co_t[3].c5).to.equal(1);
		} finally {
			game.kill();
			div.remove();
		}
	});

	it("rejects unresolved string IDs without allocating an enemy", () => {
		const div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		const game = new CanvasMasao.Game({}, div.id, { "custom-loop": LoopNoop });
		const warn = console.warn;
		const warnings = [];
		try {
			game.__st = -100;
			game.__loop();
			const mp = game.__mc.mp;
			console.warn = message => warnings.push(message);
			mp.tSet(0, 0, "300", 0);
			expect(mp.co_t).to.have.length(0);
			expect(warnings).to.have.length(1);
			expect(warnings[0]).to.contain("300");
		} finally {
			console.warn = warn;
			game.kill();
			div.remove();
		}
	});
});

describe("restart resource lifecycle", () => {
	it("releases old audio and reuses unchanged images across restarts", async () => {
		const originalAudioContext = window.AudioContext;
		const originalXHR = window.XMLHttpRequest;
		const contexts = [];
		const requests = [];
		class FakeAudioContext {
			constructor() {
				this.state = "running";
				this.destination = {};
				contexts.push(this);
			}
			createDynamicsCompressor() {
				return { connect() {} };
			}
			decodeAudioData(buffer, resolve) {
				this.finishDecode = () => resolve({ duration: 1 });
			}
			createBufferSource() {
				return { connect() {}, start() {}, disconnect() {} };
			}
			close() {
				this.state = "closed";
				return Promise.resolve();
			}
		}
		class FakeXHR {
			constructor() {
				this.status = 200;
				this.response = new ArrayBuffer(1);
				this.aborted = false;
				requests.push(this);
			}
			open(method, url) {
				this.url = url;
			}
			send() {}
			abort() {
				this.aborted = true;
			}
		}
		window.AudioContext = FakeAudioContext;
		window.XMLHttpRequest = FakeXHR;
		const div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		let game;
		try {
			const imageURL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
			game = new CanvasMasao.Game({
				se_switch: "1",
				filename_pattern: imageURL,
				filename_mapchip: imageURL
			}, div.id, { "custom-loop": LoopNoop });
			game.__st = -100;
			game.__loop();
			const mc = game.__mc;
			const firstImage = mc.gg.apt_img.get(mc.gg.apt_img_default_name);
			const firstSound = mc.gs;
			const firstKey = mc.gk;
			const firstMouse = mc.gm;
			const firstRequests = requests.slice();
			expect(firstRequests.length).to.be.greaterThan(1);
			firstRequests[0].onload();
			const finishPendingDecode = contexts[0].finishDecode;
			firstRequests[1].onload();
			contexts[0].finishDecode();
			await Promise.resolve();
			const cachedBuffer = firstSound.audioCache[firstRequests[1].url];
			const cachedIndex = firstSound.s_data.indexOf(cachedBuffer);
			expect(cachedIndex).to.be.at.least(0);

			for (let i = 0; i < 4; i++) {
				const oldContext = mc.gs.context;
				mc.restart();
				game.__loop();
				expect(oldContext.state).to.equal("closed");
				expect(mc.gg.apt_img.get(mc.gg.apt_img_default_name)).to.equal(firstImage);
				if (i === 0) {
					await sleep(10);
					expect(mc.gs.s_data[cachedIndex]).to.equal(cachedBuffer);
					expect(requests.filter(request => request.url === firstRequests[1].url)).to.have.length(1);
					mc.gs.play(cachedIndex);
				}
			}
			expect(firstRequests.slice(2).every(request => request.aborted)).to.equal(true);
			finishPendingDecode();
			await Promise.resolve();
			expect(firstSound.s_data[0]).to.equal(null);

			mc.tdb.setValue("filename_pattern", imageURL + "#changed");
			mc.restart();
			game.__loop();
			expect(mc.gg.apt_img.get(mc.gg.apt_img_default_name)).not.to.equal(firstImage);
			expect(mc.gg.apt_img_default_name).to.equal(imageURL + "#changed");

			game.__canvas.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
			document.dispatchEvent(new KeyboardEvent("keydown", { keyCode: 38 }));
			expect(mc.gk.up_f).to.equal(true);
			expect(firstKey.up_f).to.equal(false);
			expect(firstMouse.button_f).to.equal(false);
			const key = mc.gk;
			const mouse = mc.gm;
			const lastContext = mc.gs.context;
			game.kill();
			expect(lastContext.state).to.equal("closed");
			document.dispatchEvent(new KeyboardEvent("keyup", { keyCode: 38 }));
			game.__canvas.dispatchEvent(new MouseEvent("mouseup"));
			expect(key.up_f).to.equal(true);
			expect(mouse.button_f).to.equal(true);
		} finally {
			if (game) game.kill();
			window.AudioContext = originalAudioContext;
			window.XMLHttpRequest = originalXHR;
			div.remove();
		}
	});

	it("reuses decoded buffers with a real replacement AudioContext", async function () {
		if (!window.AudioContext) this.skip();
		const originalXHR = window.XMLHttpRequest;
		window.XMLHttpRequest = class {
			open() {}
			send() {}
			abort() {}
		};
		const div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		let game;
		try {
			game = new CanvasMasao.Game({ se_switch: "1" }, div.id, { "custom-loop": LoopNoop });
			game.__st = -100;
			game.__loop();
			const mc = game.__mc;
			const originalContext = mc.gs.context;
			const url = mc.getAudioURL(mc.tdb.getValue("filename_se_start"), false);
			const buffer = originalContext.createBuffer(1, 100, originalContext.sampleRate);
			mc.gs.audioCache[url] = buffer;
			mc.restart();
			game.__loop();
			await sleep(10);
			expect(originalContext.state).to.equal("closed");
			expect(mc.gs.s_data[0]).to.equal(buffer);
			const source = mc.gs.context.createBufferSource();
			source.buffer = mc.gs.s_data[0];
			source.connect(mc.gs.context.destination);
			source.start();
		} finally {
			if (game) game.kill();
			window.XMLHttpRequest = originalXHR;
			div.remove();
		}
	});

	it("stops and releases HTML audio clips on restart", () => {
		const div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		const game = new CanvasMasao.Game({ se_switch: "1" }, div.id, {
			"custom-loop": LoopNoop,
			"bc-no-webaudio": true
		});
		try {
			game.__st = -100;
			game.__loop();
			const clip = game.__mc.gs.s_data[0];
			expect(clip._dat.hasAttribute("src")).to.equal(true);
			game.__mc.restart();
			game.__loop();
			expect(clip._dat.hasAttribute("src")).to.equal(false);
		} finally {
			game.kill();
			div.remove();
		}
	});
});

/*
 * 正男ファイルのフォーマット
 * params: paramの一覧のオブジェクト
 * advanced-map: 第3版マップデータ（あれば）
 * _snapshot-frames: スナップショットを取るフレーム番号の一覧
 * _ran_seed: 乱数のseed値
 */

for (const key in window.__json__) {
	if (!/\.masao\.json$/.test(key)) {
		// 正男以外は除く
		continue;
	}
	describe(key, () => {
		it("スナップショットテスト", async () => {
			const stage = window.__json__[key];
			// 正男を設置する場所を容易
			const div = document.createElement("div");
			// IDをつける
			div.id = randomString();
			document.body.appendChild(div);
			// 正男を設置
			const game = new CanvasMasao.Game(stage.params, div.id, {
				"advanced-map": stage["advanced-map"],
				"custom-loop": LoopNoop
			});
			// XXX 時間間隔を無効化
			game.__st = -100;
			// 乱数のseed値を固定
			game.__mc.userInit = function () {
				this.mp.ran_seed = isFinite(stage._ran_seed) ? Number(stage._ran_seed) : 0x12345;
			};
			// 最初のループで初期化
			game.__loop();
			// リソースの読み込み完了まで待つ
			while (game.__mc.th_jm >= 6) {
				await sleep(20);
				game.__loop();
			}
			// 読み込み完了したので開始直前まで進める
			while (game.__mc.mp.ml_mode !== 60) {
				game.__loop();
			}
			// ゲーム開始（これが0フレーム目）
			game.__mc.startGame();
			let currentFrame = 0;
			for (const targetFrame of stage["_snapshot-frames"]) {
				while (currentFrame <= targetFrame) {
					game.__loop();
					currentFrame++;
				}
				// console.log('frame', targetFrame);
				await sleep(0);
				// スナップショットを取る
				expect(game.__mc.getSnapshot()).to.matchSnapshot();
			}

			// 終了
			game.kill();
			document.body.removeChild(div);
		});
	});
}
