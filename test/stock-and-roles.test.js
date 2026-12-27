// Runs the compiled API against a real MongoDB replica set. Redis is stubbed: it only holds revoked tokens and OTPs.
const DB_URI = process.env.TEST_DB_URI || "mongodb://127.0.0.1:27017/inventory_test";
if (!/_test$/.test(DB_URI)) throw new Error("TEST_DB_URI must name a database ending in _test, the tests drop it");
Object.assign(process.env, { NODE_ENV: "test", DB_URI, SALT_ROUND: "4", USER_ACCESS_TOKEN_SECRET_KEY: "access", USER_REFRESH_TOKEN_SECRET_KEY: "refresh" });

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const models = require("../dist/DB/model");
const routers = require("../dist/modules");
const { globalErrorHandler } = require("../dist/middleware");
const { redisService, TokenService } = require("../dist/common/services");
const authService = require("../dist/modules/auth/auth.service").default;

let server, admin, cashier;
const account = (n) => ({ username: `Test User${n}`, email: `user${n}@example.com`, password: "Password!123", confirmPassword: "Password!123" });
const call = async (token, method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, ...(await res.json()) };
};
const tokenFor = async (email) => (await new TokenService().createLoginCredentials(await models.UserModel.findOne({ email }), "test")).access_token;
const count = (results, status) => results.filter((r) => r.status === status).length;

before(async () => {
    redisService.get = async () => null;
    await mongoose.connect(DB_URI);
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

    const app = express().use(express.json());
    app.use("/user", routers.userRouter).use("/sale", routers.saleRouter).use("/product", routers.productRouter);
    app.use(globalErrorHandler);
    await new Promise((resolve) => { server = app.listen(0, resolve); });

    // An account from before roles existed, then the start-up step that makes it the admin.
    await models.UserModel.collection.insertOne({ firstName: "Old", lastName: "Owner", email: "owner@example.com", password: "x", confirmEmail: new Date(), createdAt: new Date() });
    await authService.ensureAdmin();
    admin = await tokenFor("owner@example.com");
    assert.equal((await call(admin, "POST", "/user", account(1))).status, 201);
    cashier = await tokenFor("user1@example.com");
});

after(async () => {
    server?.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

test("signup is closed once an admin exists", async () => {
    await assert.rejects(authService.signup(account(2)), { statusCode: 403 });
    await assert.rejects(authService.confirmEmail({ email: "user2@example.com", otp: "123456" }), { statusCode: 403 });
    assert.equal((await call(admin, "GET", "/user")).data.role, "admin");
});

const product = (quantity, price = 10) => models.ProductModel.create({ name: "Item", price, quantity });
const stock = async (p) => (await models.ProductModel.findById(p._id)).quantity;
const sell = (...lines) => call(cashier, "POST", "/sale", { items: lines.map(([p, quantity]) => ({ productId: String(p._id), quantity })) });

test("a cashier sells but cannot manage products, reports, cancels or accounts", async () => {
    const p = await product(5);
    const sale = await sell([p, 1]);
    assert.equal(sale.status, 201);
    assert.equal(sale.data.discount, 0);
    for (const [method, path, body] of [
        ["POST", "/product", { name: "New", price: 1 }], ["PUT", `/product/${p._id}`, { price: 1 }], ["DELETE", `/product/${p._id}`],
        ["PUT", `/sale/${sale.data._id}/cancel`], ["GET", "/sale/reports/daily"], ["POST", "/user", account(3)],
    ]) {
        assert.equal((await call(cashier, method, path, body)).status, 403, `${method} ${path}`);
    }
    assert.equal((await call(cashier, "GET", "/product?page=1&limit=5")).status, 200);
    assert.equal((await call(admin, "GET", "/sale/reports/daily")).status, 200);
    assert.equal((await call(admin, "PUT", `/product/${p._id}`, { price: 12 })).status, 200);
});

test("concurrent sales never oversell and get different invoice numbers", async () => {
    const p = await product(10);
    const results = await Promise.all(Array.from({ length: 30 }, () => sell([p, 1])));
    assert.equal(count(results, 201), 10);
    assert.equal(count(results, 400), 20);
    assert.equal(await stock(p), 0);
    assert.equal(new Set(results.filter((r) => r.status === 201).map((r) => r.data.invoiceNumber)).size, 10);
});

test("a rejected sale gives back everything it took", async () => {
    const [a, b] = [await product(5), await product(3)];
    assert.equal((await sell([a, 2], [b, 2], [b, 2])).status, 400);
    assert.deepEqual([await stock(a), await stock(b)], [5, 3]);
    assert.equal((await sell([a, 1.5])).status, 400);
});

test("cancelling twice at once returns the stock once", async () => {
    const p = await product(5);
    const { data } = await sell([p, 3]);
    const results = await Promise.all(Array.from({ length: 5 }, () => call(admin, "PUT", `/sale/${data._id}/cancel`)));
    assert.equal(count(results, 200), 1);
    assert.equal(count(results, 409), 4);
    assert.equal(await stock(p), 5);
});

const stocked = (quantity, price = 10) => product(quantity, price);
const sellOne = (p, extra = {}, quantity = 1) => call(cashier, "POST", "/sale", { items: [{ productId: String(p._id), quantity }], ...extra });

test("a sale that fails after taking stock saves nothing", async (t) => {
    const p = await stocked(5);
    t.mock.method(console, "error", () => {});
    t.mock.method(models.SaleModel, "create", async () => { throw new Error("server died here"); });
    assert.equal((await sellOne(p)).status, 500);
    assert.equal(await stock(p), 5);
});

test("the same checkout sent several times sells once", async () => {
    const p = await stocked(5);
    const requestId = "checkout-0123456789";
    const results = await Promise.all(Array.from({ length: 4 }, () => sellOne(p, { requestId })));
    results.push(await sellOne(p, { requestId }));
    assert.equal(count(results, 201), 5);
    assert.equal(new Set(results.map((r) => r.data._id)).size, 1);
    assert.equal(await stock(p), 4);
});

test("amounts are rounded to piasters", async () => {
    const p = await stocked(3, 19.99);
    const sale = await sellOne(p, { discount: 59.97 }, 3);
    assert.equal(sale.status, 201);
    assert.deepEqual([sale.data.subtotal, sale.data.total], [59.97, 0]);
});

test("the admin disables, enables and promotes accounts, and one admin always remains", async () => {
    assert.equal((await call(admin, "POST", "/user", account(7))).status, 201);
    const list = (await call(admin, "GET", "/user/accounts")).data;
    const { _id } = list.find((u) => u.email === "user7@example.com");
    const owner = list.find((u) => u.role === "admin");
    assert.equal(owner.isActive, true); // saved before the field existed
    assert.ok(list.every((u) => !("password" in u)));
    const path = `/user/accounts/${_id}`;
    const login = () => authService.login({ email: "user7@example.com", password: "Password!123" }, "test");
    const token = (await login()).access_token;

    assert.equal((await call(cashier, "GET", "/user/accounts")).status, 403);
    assert.equal((await call(cashier, "PATCH", path, { role: "admin" })).status, 403);
    assert.equal((await call(admin, "PATCH", path, {})).status, 400);
    assert.equal((await call(admin, "PATCH", path, { password: "x" })).status, 400);
    assert.equal((await call(admin, "PATCH", `/user/accounts/${owner._id}`, { role: "cashier" })).status, 409);

    assert.equal((await call(token, "GET", "/user")).status, 200);
    assert.equal((await call(admin, "PATCH", path, { isActive: false })).status, 200);
    assert.equal((await call(token, "GET", "/user")).status, 401);
    await assert.rejects(login(), { statusCode: 403 });
    assert.equal((await call(admin, "PATCH", path, { isActive: true })).status, 200);
    assert.equal((await call(token, "GET", "/user")).status, 401); // the old session stays closed

    for (let i = 0; i < 5; i++) {
        await models.UserModel.updateMany({ _id: { $in: [_id, owner._id] } }, { role: "admin", $unset: { changeCredentialsTime: 1 } });
        const second = await tokenFor("user7@example.com");
        await Promise.all([call(admin, "PATCH", path, { role: "cashier" }), call(second, "PATCH", `/user/accounts/${owner._id}`, { role: "cashier" })]);
        assert.equal(await models.UserModel.countDocuments({ role: "admin" }), 1);
    }
    await models.UserModel.updateOne({ _id: owner._id }, { role: "admin" });
    await models.UserModel.updateOne({ _id }, { role: "cashier" });
});

test("a reset code stops working after 5 tries", async (t) => {
    const { generateHash } = require("../dist/common/utils/security");
    const hash = await generateHash({ plaintext: "123456" });
    let tries = 0;
    t.mock.method(redisService, "get", async () => hash);
    t.mock.method(redisService, "incr", async () => ++tries);
    t.mock.method(redisService, "expire", async () => 1);
    await authService.verifyForgotPasswordCode("user1@example.com", "123456");
    const guesses = await Promise.allSettled(Array.from({ length: 10 }, () => authService.verifyForgotPasswordCode("user1@example.com", "000000")));
    assert.equal(guesses.filter((g) => g.reason.message === "Invalid otp").length, 4);
    await assert.rejects(authService.verifyForgotPasswordCode("user1@example.com", "123456"), { statusCode: 409 });
});

test("an expired or forged token gets 401, so the frontend refreshes it", async () => {
    const jwt = require("jsonwebtoken");
    const sub = String((await models.UserModel.findOne({ role: "admin" }))._id);
    const options = { audience: "0", jwtid: "x" };
    assert.equal((await call(jwt.sign({ sub }, "access", { ...options, expiresIn: -10 }), "GET", "/user")).status, 401);
    assert.equal((await call(jwt.sign({ sub }, "wrong", { ...options, expiresIn: 60 }), "GET", "/user")).status, 401);
});

test("search treats special characters as plain text", async () => {
    await models.ProductModel.create([{ name: "Panadol (500mg)", price: 1, quantity: 1 }, { name: "Panadol X500mgX", price: 1, quantity: 1 }]);
    const names = async (text) => (await call(cashier, "GET", `/product?search=${encodeURIComponent(text)}`)).data.products.map((p) => p.name);
    assert.deepEqual(await names("(500MG)"), ["Panadol (500mg)"]);
    assert.deepEqual(await names("("), ["Panadol (500mg)"]);
    assert.equal((await call(cashier, "GET", "/sale?invoiceNumber=(")).status, 200);
});

test("reports and invoice lists follow the Cairo day in summer and winter", async (t) => {
    const at = (iso) => models.SaleModel.collection.insertOne({ invoiceNumber: iso, items: [], total: 1, discount: 0, status: "completed", createdAt: new Date(iso) });
    await at("2026-07-10T20:59:00Z"); // 23:59 on the 10th, UTC+3
    await at("2026-07-10T21:30:00Z"); // 00:30 on the 11th, UTC+3
    await at("2026-01-10T21:30:00Z"); // 23:30 on the 10th, UTC+2
    await at("2026-10-29T21:30:00Z"); // 23:30 on the 29th, the hour that repeats when DST ends
    for (const [date, expected] of [["2026-07-10", 1], ["2026-07-11", 1], ["2026-01-10", 1], ["2026-01-11", 0], ["2026-10-29", 1], ["2026-10-30", 0]]) {
        assert.equal((await call(admin, "GET", `/sale/reports/daily?date=${date}`)).data.totalSales, expected, `report ${date}`);
        assert.equal((await call(admin, "GET", `/sale?startDate=${date}&endDate=${date}`)).data.pagination.total, expected, `list ${date}`);
    }
    // Without a date, "today" is the Cairo day even while UTC is still on the day before.
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-07-10T21:45:00Z") });
    const saleService = require("../dist/modules/sale/sale.service").default;
    assert.equal((await saleService.dailyReport({})).totalSales, 1);
});
