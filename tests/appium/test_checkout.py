"""Native accessibility checks on a dedicated local Android emulator."""

import os
import re

import pytest
from appium import webdriver
from appium.options.android import UiAutomator2Options
from appium.webdriver.common.appiumby import AppiumBy
from selenium.common.exceptions import TimeoutException
from selenium.webdriver.support.ui import WebDriverWait


@pytest.fixture(scope="module")
def mobile():
    endpoint = os.environ["HEALSPEC_APPIUM_URL"]
    serial = os.environ["HEALSPEC_ANDROID_SERIAL"]
    scenario = os.environ["HEALSPEC_APPIUM_SCENARIO"]
    port = int(os.environ["HEALSPEC_APPIUM_QUOTE_PORT"])
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+", endpoint) or not re.fullmatch(r"emulator-\d+", serial):
        pytest.fail("Expected a loopback Appium server and an emulator serial")
    if scenario not in {"BASELINE", "DRIFT_UI"} or not 1 <= port <= 65535:
        pytest.fail("Expected a synthetic checkout scenario and port")

    options = UiAutomator2Options().load_capabilities({
        "platformName": "Android",
        "appium:automationName": "UiAutomator2",
        "appium:udid": serial,
        "appium:app": os.environ["HEALSPEC_APPIUM_APK"],
        "appium:appPackage": "org.healspec.synthetic",
        "appium:appActivity": ".CheckoutActivity",
        "appium:optionalIntentArguments": f"--es healspecScenario {scenario} --ei healspecQuotePort {port}",
        "appium:autoGrantPermissions": True,
        "appium:fullReset": True,
        "appium:adbExecTimeout": 30000,
        "appium:uiautomator2ServerLaunchTimeout": 60000,
    })
    with webdriver.Remote(endpoint, options=options) as driver:
        print(f"UiAutomator2 | Android {driver.capabilities.get('platformVersion', 'unknown')}")
        yield driver


def test_mobile_checkout_opens(mobile):
    title = mobile.find_element(AppiumBy.ACCESSIBILITY_ID, "checkout-title")
    assert title.text == "Synthetic mobile checkout"


def test_registered_mobile_button_returns_quote(mobile):
    try:
        button = WebDriverWait(mobile, 4).until(
            lambda driver: driver.find_element(AppiumBy.ACCESSIBILITY_ID, "quote-submit")
        )
    except TimeoutException:
        pytest.fail("HEALSPEC_LOCATOR_MISMATCH: quote-submit was absent", pytrace=False)
    button.click()
    WebDriverWait(mobile, 10).until(
        lambda driver: driver.find_element(AppiumBy.ACCESSIBILITY_ID, "quote-result").text == "INR 8500.00"
    )
