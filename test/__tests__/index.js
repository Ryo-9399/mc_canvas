import { use, expect } from "chai";
import { matchSnapshot } from "chai-karma-snapshot";
import randomString from "../helpers/random-string";
import { LoopNoop } from "../helpers/loop";
import { sleep } from "../helpers/sleep";

// Instruct chai to use matchSnapshot plugin.
use(matchSnapshot);

describe("game screen transform", () => {
	let div, game, mc, api, ctx;

	beforeEach(() => {
		div = document.createElement("div");
		div.id = randomString();
		document.body.appendChild(div);
		game = new CanvasMasao.Game({
			se_switch: "1",
			filename_pattern: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
			filename_mapchip: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
		}, div.id, {
			"custom-loop": LoopNoop,
			userJSCallback() {}
		});
		game.__st = -100;
		game.__loop();
		mc = game.__mc;
		api = mc.masaoJSSAppletEmulator;
		ctx = mc.gg.os_g._ctx;
	});

	afterEach(() => {
		game.kill();
		div.remove();
	});

	function pixel(x, y) {
		return Array.from(ctx.getImageData(x, y, 1, 1).data);
	}

	async function startPlaying() {
		while (mc.th_jm >= 6) {
			await sleep(20);
			game.__loop();
		}
		while (mc.mp.ml_mode !== 60) game.__loop();
		mc.startGame();
		for (let i = 0; i < 200 && mc.mp.ml_mode !== 100; i++) game.__loop();
		expect(mc.mp.ml_mode).to.equal(100);
	}

	it("zooms around the specified screen coordinate and clears the uncovered area", () => {
		ctx.fillStyle = "blue";
		ctx.fillRect(0, 0, 512, 320);
		ctx.fillStyle = "red";
		ctx.fillRect(96, 96, 16, 16);
		api.setScreenTransform(128, 128, 2, 0);
		mc.gg.applyScreenTransform();
		expect(pixel(80, 80)).to.deep.equal([255, 0, 0, 255]);

		ctx.fillStyle = "blue";
		ctx.fillRect(0, 0, 512, 320);
		ctx.fillStyle = "red";
		ctx.fillRect(96, 96, 16, 16);
		api.setScreenTransform(128, 128, 0.5, 0);
		mc.gg.applyScreenTransform();
		expect(pixel(117, 117)).to.deep.equal([255, 0, 0, 255]);
		expect(pixel(10, 10)).to.deep.equal([0, 0, 0, 255]);
	});

	it("rotates clockwise, resets, and rejects invalid settings without changing them", () => {
		ctx.fillStyle = "blue";
		ctx.fillRect(0, 0, 512, 320);
		ctx.fillStyle = "red";
		ctx.fillRect(110, 100, 10, 10);
		api.setScreenTransform(100, 100, 1, 90);
		expect(() => api.setScreenTransform(0, 0, 0, 0)).to.throw(RangeError);
		expect(() => api.setScreenTransform(NaN, 0, 1, 0)).to.throw(RangeError);
		mc.gg.applyScreenTransform();
		expect(pixel(95, 115)).to.deep.equal([255, 0, 0, 255]);
		expect(pixel(500, 300)).to.deep.equal([0, 0, 0, 255]);
		api.setScreenTransform(0, 0, 1, 360);
		expect(mc.gg.screenTransform).to.equal(null);
		api.setScreenTransform(100, 100, 1, 90);
		api.resetScreenTransform();
		ctx.fillStyle = "lime";
		ctx.fillRect(0, 0, 10, 10);
		mc.gg.applyScreenTransform();
		expect(pixel(5, 5)).to.deep.equal([0, 255, 0, 255]);
	});

	it("keeps all status indicators fixed after transforming the world", async () => {
		await startPlaying();
		const calls = [];
		const transform = mc.gg.applyScreenTransform.bind(mc.gg);
		mc.gg.applyScreenTransform = () => {
			calls.push("world");
			transform();
		};
		const menu = mc.mp.km.drawMenus.bind(mc.mp.km);
		mc.mp.km.drawMenus = () => {
			calls.push("menu");
			menu();
		};
		const score = mc.mp.drawScore.bind(mc.mp);
		mc.mp.drawScore = () => {
			calls.push("score");
			score();
			ctx.fillStyle = "lime";
			ctx.fillRect(0, 0, 10, 10);
		};
		const item = mc.mp.drawItem.bind(mc.mp);
		mc.mp.drawItem = () => {
			calls.push("items");
			item();
		};
		const text = [];
		const drawString = mc.mp.hg.drawString.bind(mc.mp.hg);
		mc.mp.hg.drawString = (value, x, y) => {
			text.push({ value, x, y });
			return drawString(value, x, y);
		};
		for (const [index, color] of [[3, "red"], [4, "lime"]]) {
			const image = new CanvasMasao.ImageBuff(32, 32);
			const imageCtx = image.getGraphics()._ctx;
			imageCtx.fillStyle = color;
			imageCtx.fillRect(0, 0, 32, 32);
			mc.gg.spt_option_img[index] = image;
		}
		mc.mp.spot_c = 200;
		mc.mp.j_hp_v = true;
		mc.mp.j_hp_moji = "HP";
		mc.mp.j_hp = 7;
		mc.mp.gauge_v = true;
		mc.mp.gauge_text = "GAUGE";
		mc.mp.gauge_value = 100;
		mc.mp.gamecolor_gauge_back1 = { r: 255, g: 0, b: 255, a: 255 };
		mc.mp.j_jet_fuel = 80;
		mc.mp.j_gr_kazu = 3;
		mc.mp.dkey_count = [1, 1];
		api.setScreenTransform(256, 160, 0.5, 90);
		game.__loop();
		expect(calls).to.deep.equal(["world", "menu", "score", "items"]);
		expect(pixel(5, 5)).to.deep.equal([0, 255, 0, 255]);
		expect(pixel(41, (14 + mc.mp.moji_size) * 2 - 6 + 33)).to.deep.equal([255, 0, 255, 255]);
		expect(pixel(12, 284)).to.deep.equal([255, 0, 0, 255]);
		expect(pixel(48, 284)).to.deep.equal([0, 255, 0, 255]);
		expect(text.some(entry => entry.value.includes(mc.mp.moji_score) && entry.x === 40)).to.equal(true);
		expect(text.some(entry => entry.value === "HP 7" && entry.x === 40)).to.equal(true);
		expect(text.some(entry => entry.value === "GAUGE" && entry.x === 40)).to.equal(true);
		expect(text.some(entry => entry.value.includes(mc.mp.moji_jet) && entry.value.includes(mc.mp.moji_grenade) && entry.x === 40)).to.equal(true);
		calls.length = 0;
		api.resetScreenTransform();
		game.__loop();
		expect(calls).to.deep.equal(["menu", "score", "items"]);
	});

	it("draws boss gauge names and message windows after the world transform", async () => {
		await startPlaying();
		const calls = [];
		const transform = mc.gg.applyScreenTransform.bind(mc.gg);
		mc.gg.applyScreenTransform = () => {
			calls.push("world");
			transform();
		};
		const drawString = mc.mp.hg.drawString.bind(mc.mp.hg);
		mc.mp.hg.drawString = (value, x, y) => {
			calls.push({ value, x, y });
			return drawString(value, x, y);
		};
		expect(api.showGauge(150, "Original Boss 15 / 20")).to.equal(true);
		expect(api.showMessage(30, "Speaker", "First line", "Second line", "Third line")).to.equal(true);
		api.setScreenTransform(256, 160, 0.7, 60);
		game.__loop();
		const worldIndex = calls.indexOf("world");
		expect(worldIndex).to.be.at.least(0);
		for (const value of ["Original Boss 15 / 20", "Speaker", "First line", "Second line", "Third line"]) {
			const index = calls.findIndex(entry => entry.value === value);
			expect(index, value).to.be.greaterThan(worldIndex);
		}
		const boss = calls.find(entry => entry.value === "Original Boss 15 / 20");
		expect([boss.x, boss.y]).to.deep.equal([64, 58]);
		const speaker = calls.find(entry => entry.value === "Speaker");
		expect([speaker.x, speaker.y]).to.deep.equal([214, 74]);
	});

	it("leaves stage and pause screens unchanged while a transform is configured", async () => {
		await startPlaying();
		for (let index = 52; index <= 57; index++) {
			const image = new CanvasMasao.ImageBuff(32, 32);
			const imageCtx = image.getGraphics()._ctx;
			imageCtx.fillStyle = "rgb(" + (index * 3) + ", 60, 120)";
			imageCtx.fillRect(0, 0, 32, 32);
			mc.gg.spt_img[0][index] = image;
		}
		const render = (mode, transformed) => {
			ctx.fillStyle = "rgb(30, 60, 90)";
			ctx.fillRect(0, 0, 512, 320);
			if (transformed) api.setScreenTransform(256, 160, 0.6, 45);
			else api.resetScreenTransform();
			mc.mp.ml_mode = mode;
			mc.mp.ml_mode_c = 0;
			mc.mp.mainLoop();
			return ctx.getImageData(0, 0, 512, 320).data;
		};
		for (const mode of [90, 110]) {
			const normal = render(mode, false);
			const transformed = render(mode, true);
			expect(normal.some((value, i) => value !== transformed[i]), `mode ${mode}`).to.equal(false);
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
