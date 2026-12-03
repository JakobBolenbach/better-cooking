// Every test starts without the sitemaps that an earlier test kept in memory (src/chains/aldiRegularRun.ts).
import { beforeEach } from "vitest";
import { forgetSitemaps } from "../src/chains/aldiRegularRun";

beforeEach(() => forgetSitemaps());
