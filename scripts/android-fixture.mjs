import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { missing } from "../src/core/path-guard.ts";
import { runCheck } from "./browser-gate.mjs";

export async function buildAndroidFixture(root, directory, env) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  if (!sdk || !env.JAVA_HOME) throw new Error("Set ANDROID_HOME and JAVA_HOME for the Android SDK and JDK");
  const suffix = process.platform === "win32" ? ".exe" : "";
  const jdk = name => join(env.JAVA_HOME, "bin", name + suffix);
  const tools = join(sdk, "build-tools", "35.0.0");
  const platform = join(sdk, "platforms", "android-35", "android.jar");
  const classes = join(directory, "classes");
  const dex = join(directory, "dex");
  const unsigned = join(directory, "unsigned.apk");
  const aligned = join(directory, "aligned.apk");
  const apk = join(directory, "checkout.apk");
  await mkdir(classes, { recursive: true });
  await mkdir(dex, { recursive: true });
  const build = async (command, args, cwd = root, environment = env) => {
    const { code } = await runCheck(cwd, command, args, environment);
    if (code !== 0) throw new Error(`Android fixture build step failed with exit ${code}`);
  };

  await build(jdk("javac"), [
    "--release", "8", "-classpath", platform, "-d", classes, "tests/appium/CheckoutActivity.java",
  ]);
  const jar = join(directory, "classes.jar");
  await build(jdk("jar"), ["cf", jar, "-C", classes, "."]);
  await build(jdk("java"), ["-cp", join(tools, "lib", "d8.jar"), "com.android.tools.r8.D8",
    "--lib", platform, "--min-api", "23", "--output", dex, jar]);
  const aapt = join(tools, "aapt" + suffix);
  await build(aapt, ["package", "-f", "-M", "tests/appium/AndroidManifest.xml", "-I", platform, "-F", unsigned]);
  await build(aapt, ["add", unsigned, "classes.dex"], dex);
  await build(join(tools, "zipalign" + suffix), ["-f", "4", unsigned, aligned]);
  const keyDirectory = await mkdtemp(join(tmpdir(), "healspec-app-sign-"));
  const key = join(keyDirectory, "fixture.p12");
  const signingEnv = { ...env, HEALSPEC_FIXTURE_KEY_PASSWORD: randomBytes(18).toString("hex") };
  try {
    await build(jdk("keytool"), [
      "-genkeypair", "-keyalg", "RSA", "-keysize", "2048", "-alias", "healspec",
      "-dname", "CN=HealSpec Synthetic Fixture", "-validity", "365", "-keystore", key,
      "-storetype", "PKCS12", "-storepass:env", "HEALSPEC_FIXTURE_KEY_PASSWORD",
    ], root, signingEnv);
    await build(jdk("java"), ["-jar", join(tools, "lib", "apksigner.jar"), "sign", "--ks", key,
      "--ks-pass", "env:HEALSPEC_FIXTURE_KEY_PASSWORD", "--out", apk, aligned], root, signingEnv);
  } finally {
    await unlink(key).catch(error => { if (!missing(error)) throw error; });
    await rmdir(keyDirectory);
  }
  await build(jdk("java"), ["-jar", join(tools, "lib", "apksigner.jar"), "verify", apk]);
  return apk;
}
