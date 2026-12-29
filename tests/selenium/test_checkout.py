"""Native Selenium checks for the synthetic checkout served by the smoke script."""

import os
import re

import pytest
import selenium
from selenium import webdriver
from selenium.webdriver.common.by import By


@pytest.fixture(scope="module")
def checkout_url():
    url = os.environ.get("HEALSPEC_SELENIUM_URL", "")
    if not re.fullmatch(r"http://127\.0\.0\.1:\d+", url):
        pytest.fail("Expected the HealSpec loopback checkout URL")
    return url


@pytest.fixture(scope="module")
def browser():
    name = os.environ.get("HEALSPEC_SELENIUM_BROWSER", "edge")
    if name == "edge":
        browser_class, options = webdriver.Edge, webdriver.EdgeOptions()
        service_class = webdriver.EdgeService
    elif name == "chrome":
        browser_class, options = webdriver.Chrome, webdriver.ChromeOptions()
        service_class = webdriver.ChromeService
    else:
        pytest.fail("Choose edge or chrome")

    options.add_argument("--headless=new")
    options.add_argument("--disable-background-networking")
    binary = os.environ.get("HEALSPEC_SELENIUM_BINARY")
    if binary:
        options.binary_location = binary
    service = service_class(executable_path=os.environ.get("HEALSPEC_SELENIUM_DRIVER"))
    with browser_class(options=options, service=service) as driver:
        driver.set_page_load_timeout(10)
        print(f"Selenium {selenium.__version__} | {name} {driver.capabilities['browserVersion']}")
        yield driver


def test_checkout_loads(browser, checkout_url):
    browser.get(checkout_url)
    assert browser.title == "Synthetic insurance checkout"


def test_registered_quote_button_submits(browser, checkout_url):
    browser.get(checkout_url)
    button = browser.find_element(By.CSS_SELECTOR, 'button[data-testid="quote-submit"]')
    assert button.is_enabled()
    button.click()
    assert "INR 8500.00" in browser.find_element(By.CSS_SELECTOR, "main p strong").text
