let allResults = [];
let isProVersion = false;
const MAX_FREE_RESULTS = 10;

function initializeModal() {
    const modal = document.getElementById('license-modal');
    const upgradeButton = document.getElementById('upgrade-button');
    const upgradeBtn = document.querySelector('.upgrade-btn');
    const closeBtn = document.querySelector('.close');
    const verifyButton = document.getElementById('verifyButton');

    upgradeButton.addEventListener('click', () => {
        modal.style.display = 'block';
    });

    upgradeBtn?.addEventListener('click', () => {
        modal.style.display = 'block';
    });

    closeBtn.addEventListener('click', () => {
        modal.style.display = 'none';
    });

    window.addEventListener('click', (event) => {
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    });

    verifyButton.addEventListener('click', verifyLicense);
}

function initializeLicenseVerification() {
    const licenseKeyInput = document.getElementById('licenseKey');
    const verifyButton = document.getElementById('verifyButton');
    const statusDiv = document.getElementById('status');
    const getLicenseButton = document.getElementById('getLicenseButton');

    // Check license status on load
    checkStoredLicense();

    verifyButton.addEventListener('click', function() {
        const licenseKey = licenseKeyInput.value.trim();
        
        if (!licenseKey) {
            statusDiv.className = 'error';
            statusDiv.textContent = 'Please enter a license key';
            return;
        }

        statusDiv.className = 'loading';
        statusDiv.textContent = 'Verifying license...';

        chrome.runtime.sendMessage(
            { action: "verifyLicense", licenseKey: licenseKey },
            function(response) {
                if (response.isValid) {
                    const purchase = response.purchaseData;
                    const purchaseDate = new Date(purchase.created_at).toLocaleDateString();
                    
                    statusDiv.className = 'success';
                    statusDiv.innerHTML = `
                        <div>✓ License verified successfully!</div>
                        <div style="margin-top: 10px;">
                            <p>Email: ${purchase.email}</p>
                            <p>Purchase Date: ${purchaseDate}</p>
                            <p>License Uses: ${purchase.uses || 0}</p>
                        </div>
                    `;
                    
                    isProVersion = true;
                    updateUIForProVersion();
                    
                    setTimeout(() => {
                        document.getElementById('license-modal').style.display = "none";
                    }, 2000);
                } else {
                    statusDiv.className = 'error';
                    statusDiv.textContent = `Invalid license: ${response.error || 'Verification failed'}`;
                }
            }
        );
    });

    getLicenseButton.addEventListener('click', () => {
        chrome.tabs.create({ url: 'https://hritikkumarkota.gumroad.com/l/psyhyd' });
    });
}

function checkStoredLicense() {
    chrome.runtime.sendMessage({ action: "checkLicenseStatus" }, function(licenseStatus) {
        if (licenseStatus?.isValid) {
            isProVersion = true;
            updateUIForProVersion();
        }
    });
}

function updateUIForProVersion() {
    const licenseContainer = document.querySelector('.free-version-notice');
    if (licenseContainer) {
        licenseContainer.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
                <div>
                    <i class="fas fa-check-circle"></i> Pro Version Active
                </div>
                <button id="changeLicense" class="change-license-btn">
                    Change License
                </button>
            </div>`;
        licenseContainer.style.color = '#25d366';
        
        // Add event listener for the change license button
        document.getElementById('changeLicense')?.addEventListener('click', () => {
            document.getElementById('license-modal').style.display = 'block';
        });
    }
}

// Add license expiration listener
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "licenseExpired") {
        isProVersion = false;
        const licenseContainer = document.querySelector('.free-version-notice');
        if (licenseContainer) {
            licenseContainer.innerHTML = `
                <i class="fas fa-exclamation-circle"></i> 
                License Expired - <a href="#" id="renewLicense">Renew Now</a>
            `;
            licenseContainer.style.color = '#ff4444';
            
            document.getElementById('renewLicense')?.addEventListener('click', (e) => {
                e.preventDefault();
                document.getElementById('upgrade-button').click();
            });
        }
        
        // Show expiration notification
        if (Notification.permission === "granted") {
            new Notification("License Expired", {
                body: request.message,
                icon: "img/whatsapplogo.png"
            });
        }
    } else if (request.action === "displayResults") {
        allResults = allResults.concat(request.results);
        displayResults(allResults);
    } else if (request.action === "scrapingComplete") {
        const loadingIndicator = document.querySelector('.loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.remove();
        }
        const resultsContainer = document.getElementById('results-container');
        resultsContainer.insertAdjacentHTML('beforeend', '<p>Scraping completed!</p>');
    }
});

document.addEventListener('DOMContentLoaded', function() {
    // Load localized strings
    loadLocalizedStrings();
    
    // Establish connection with the background script
    const port = chrome.runtime.connect({ name: "sidePanel" });
    
    // Setup form toggle functionality
    const formContainer = document.getElementById('form-container');
    const formToggle = document.getElementById('form-toggle');
    const resultsContainer = document.getElementById('results-container');
    
    // By default show the form when there are no results
    if (resultsContainer.childElementCount === 0) {
        formContainer.classList.remove('collapsed');
        formToggle.classList.remove('collapsed');
    }
    
    formToggle.addEventListener('click', function() {
        formContainer.classList.toggle('collapsed');
        formToggle.classList.toggle('collapsed');
        
        // Store preference in local storage
        chrome.storage.local.set({
            'formCollapsed': formContainer.classList.contains('collapsed')
        });
    });
    
    // Only load collapsed state if there are already results
    chrome.storage.local.get(['formCollapsed'], function(result) {
        if (result.formCollapsed && resultsContainer.childElementCount > 0) {
            formContainer.classList.add('collapsed');
            formToggle.classList.add('collapsed');
        }
    });
    
    const websiteSelect = document.getElementById('website-select');
    const customWebsiteInput = document.getElementById('custom-website-input');
    const keywordInput = document.getElementById('keyword-input');
    const groupCountInput = document.getElementById('group-count');
    const searchButton = document.getElementById('search-and-scrape-button');
    const joinAllButton = document.querySelector('.join-all');
    const exportAllButton = document.querySelector('.export-all');
    
    // Setup the rate link to open the Chrome Web Store review page
    const rateLink = document.getElementById('footer-rate-link');
    rateLink.addEventListener('click', function(e) {
        e.preventDefault();
        // Open Chrome Web Store review page
        chrome.tabs.create({
            url: 'https://chrome.google.com/webstore/detail/dnhlhdlclknabfhnchaldipcidafnodj/reviews'
        });
    });

    websiteSelect.addEventListener('change', function() {
        if (this.value === 'custom') {
            customWebsiteInput.style.display = 'block';
        } else {
            customWebsiteInput.style.display = 'none';
        }
    });

    searchButton.addEventListener('click', searchAndScrape);
    joinAllButton.addEventListener('click', joinAllGroups);
    exportAllButton.addEventListener('click', exportAllGroups);

    initializeModal();
    checkLicenseStatus();
    initializeLicenseVerification();
    checkStoredLicense();
});

// Function to load all localized strings
function loadLocalizedStrings() {
    // App title
    document.getElementById('app-title').textContent = chrome.i18n.getMessage('appTitle');
    
    // Warning text
    document.getElementById('warning-text').textContent = chrome.i18n.getMessage('warning');
    
    // License info
    document.getElementById('free-version-notice').textContent = chrome.i18n.getMessage('freeVersionNotice');
    document.getElementById('upgrade-now-text').textContent = chrome.i18n.getMessage('upgradeNow');
    
    // Form elements
    document.getElementById('search-options-text').textContent = chrome.i18n.getMessage('searchOptions');
    document.getElementById('select-website').textContent = chrome.i18n.getMessage('selectWebsite');
    document.getElementById('google-option').textContent = chrome.i18n.getMessage('google');
    document.getElementById('instagram-option').textContent = chrome.i18n.getMessage('instagram');
    document.getElementById('facebook-option').textContent = chrome.i18n.getMessage('facebook');
    document.getElementById('twitter-option').textContent = chrome.i18n.getMessage('twitter');
    document.getElementById('pinterest-option').textContent = chrome.i18n.getMessage('pinterest');
    document.getElementById('linkedin-option').textContent = chrome.i18n.getMessage('linkedin');
    document.getElementById('add-website-option').textContent = chrome.i18n.getMessage('addYourWebsite');
    
    // Input placeholders
    document.getElementById('custom-website').placeholder = chrome.i18n.getMessage('enterWebsite');
    document.getElementById('keyword-input').placeholder = chrome.i18n.getMessage('enterKeyword');
    document.getElementById('group-count').placeholder = chrome.i18n.getMessage('numberOfGroups');
    
    // Buttons
    document.getElementById('search-button-text').textContent = chrome.i18n.getMessage('search');
    document.getElementById('results-header-text').textContent = chrome.i18n.getMessage('results');
    document.getElementById('join-all-text').textContent = chrome.i18n.getMessage('joinAllGroups');
    document.getElementById('export-all-text').textContent = chrome.i18n.getMessage('exportAll');
    document.getElementById('rate-us-text').textContent = chrome.i18n.getMessage('rateUs');
    
    // License modal
    document.getElementById('upgrade-to-pro-text').textContent = chrome.i18n.getMessage('upgradeToPro');
    document.getElementById('license-key-label').textContent = chrome.i18n.getMessage('licenseKey');
    document.getElementById('licenseKey').placeholder = chrome.i18n.getMessage('enterLicenseKey');
    document.getElementById('verify-license-text').textContent = chrome.i18n.getMessage('verifyLicense');
    document.getElementById('get-license-text').textContent = chrome.i18n.getMessage('getLicense');
}

function searchAndScrape() {
    allResults = []; // Reset results
    const websiteSelect = document.getElementById('website-select');
    const customWebsite = document.getElementById('custom-website');
    const keyword = document.getElementById('keyword-input').value;
    const groupCount = document.getElementById('group-count').value;

    let website = websiteSelect.value;
    if (website === 'custom') {
        website = customWebsite.value;
    }

    if ((!website && websiteSelect.value !== 'all') || !keyword || !groupCount) {
        alert(chrome.i18n.getMessage('fillAllFields'));
        return;
    }

    let query = `"${keyword}" https://chat.whatsapp.com`;
    if (website && website !== 'all') {
        query = `site:${website} ${query}`;
    }

    // Show loading indicator
    const resultsContainer = document.getElementById('results-container');
    resultsContainer.innerHTML = `
        <div class="loading-indicator">
            <div class="spinner"></div>
            <p>${chrome.i18n.getMessage('searchingInProgress')}</p>
        </div>
    `;
    
    // Apply expanded class to results container
    resultsContainer.classList.add('results-container-expanded');

    // Auto-collapse the form to make more room for results
    const formContainer = document.getElementById('form-container');
    const formToggle = document.getElementById('form-toggle');
    
    formContainer.classList.add('collapsed');
    formToggle.classList.add('collapsed');
    
    chrome.storage.local.set({
        'formCollapsed': true
    });

    // Send message to background script to start scraping
    chrome.runtime.sendMessage({
        action: "searchAndScrape", 
        query: query, 
        groupCount: parseInt(groupCount)
    });
}

/**
 * Check if a URL is a valid and complete WhatsApp group link
 * @param {string} url - The URL to check
 * @returns {boolean} - True if valid and complete WhatsApp link, false otherwise
 */
function isValidWhatsAppLink(url) {
    if (!url) return false;
    
    // Normalize the URL to lowercase for easier checking
    const lowerUrl = url.toLowerCase();
    
    // Direct WhatsApp group invite links must have the proper format
    if (lowerUrl.includes('chat.whatsapp.com/')) {
        // Extract the invite code and check its format
        const chatLinkRegex = /chat\.whatsapp\.com\/([a-zA-Z0-9_-]{10,})/i;
        const match = url.match(chatLinkRegex);
        
        // If we found a match and the invite code is at least 10 characters long
        if (match && match[1] && match[1].length >= 10) {
            return true;
        }
        return false; // Invalid or incomplete chat.whatsapp.com link
    }
    
    // WhatsApp "wa.me" direct links must have a valid phone number
    if (lowerUrl.includes('wa.me/')) {
        const waLinkRegex = /wa\.me\/(\d{10,})/i;
        const match = url.match(waLinkRegex);
        
        // If we found a match and the phone number is at least 10 digits
        if (match && match[1] && match[1].length >= 10) {
            return true;
        }
        return false; // Invalid or incomplete wa.me link
    }
    
    // WhatsApp API links must have proper parameters
    if (lowerUrl.includes('api.whatsapp.com/send')) {
        const apiLinkRegex = /api\.whatsapp\.com\/send\?([^"'\s]*phone=\d{10,}[^"'\s]*)/i;
        const match = url.match(apiLinkRegex);
        
        // Must have a phone parameter with at least 10 digits
        if (match && match[1]) {
            return true;
        }
        return false; // Invalid or incomplete API link
    }
    
    // WhatsApp web links
    if (lowerUrl.includes('web.whatsapp.com/')) {
        // These are generally not group invite links, but we'll be lenient
        // and accept them if they have enough structure
        if (url.length > 30) { // Arbitrary check for a reasonably complete URL
            return true;
        }
        return false;
    }
    
    return false; // By default, reject URLs that don't match our criteria
}

function displayResults(results) {
    const resultsContainer = document.getElementById('results-container');
    const resultCountElement = document.getElementById('result-count');
    
    // Remove loading indicator if present
    const loadingIndicator = resultsContainer.querySelector('.loading-indicator');
    if (loadingIndicator) {
        loadingIndicator.remove();
    }
    
    // If no existing results, clear the container
    if (!document.querySelector('.result-item')) {
        resultsContainer.innerHTML = '';
    }

    if (results.length === 0) {
        if (resultsContainer.innerHTML === '') {
            resultsContainer.innerHTML = `<p class="no-results">${chrome.i18n.getMessage('noResults')}</p>`;
            
            // When no results, show the form and remove expanded class
            resultsContainer.classList.remove('results-container-expanded');
            document.getElementById('form-container').classList.remove('collapsed');
            document.getElementById('form-toggle').classList.remove('collapsed');
        }
        resultCountElement.textContent = '0';
        return;
    }

    // Update result count in header
    resultCountElement.textContent = results.length.toString();
    
    // Keep the results container expanded
    resultsContainer.classList.add('results-container-expanded');

    const displayResults = isProVersion ? results : results.slice(0, MAX_FREE_RESULTS);
    
    // Find the last index we've already displayed
    const existingItems = document.querySelectorAll('.result-item');
    const startIndex = existingItems.length;
    
    // Only append new results
    for (let i = startIndex; i < displayResults.length; i++) {
        const item = displayResults[i];
        const resultItem = document.createElement('div');
        resultItem.className = 'result-item';
        
        // Check if the link is a valid WhatsApp link
        const isWhatsAppLink = isValidWhatsAppLink(item.link);
        
        // Determine if it's a WhatsApp link but incomplete
        const isIncompleteWhatsAppLink = !isWhatsAppLink && 
            (item.link.toLowerCase().includes('whatsapp') || 
             item.link.toLowerCase().includes('wa.me'));
        
        // Truncate long titles for title attribute while keeping full display
        let titleTooltip = item.name;
        let displayName = item.name;
        
        // Create the HTML for the result item
        let resultHTML = `<h3 title="${titleTooltip}">${displayName}</h3>`;
        
        // Get displayable link with full URL in title attribute
        resultHTML += `<p title="${item.link}">${item.link}</p>`;
        
        // Only add Join and Copy buttons for valid WhatsApp links
        if (isWhatsAppLink) {
            resultHTML += `
                <div class="result-actions">
                    <button class="join" data-link="${item.link}">${chrome.i18n.getMessage('join')}</button>
                    <button class="copy" data-link="${item.link}">${chrome.i18n.getMessage('copyLink')}</button>
                </div>
            `;
        } else if (isIncompleteWhatsAppLink) {
            resultHTML += `
                <div class="result-actions">
                    <span class="invalid-link incomplete">${chrome.i18n.getMessage('incompleteWhatsAppURL')}</span>
                </div>
            `;
        } else {
            resultHTML += `
                <div class="result-actions">
                    <span class="invalid-link">${chrome.i18n.getMessage('notDirectWhatsAppLink')}</span>
                </div>
            `;
        }
        
        resultItem.innerHTML = resultHTML;
        resultsContainer.appendChild(resultItem);
    }

    if (!isProVersion && results.length > MAX_FREE_RESULTS && !document.querySelector('.upgrade-note')) {
        const upgradeNote = document.createElement('div');
        upgradeNote.className = 'upgrade-note';
        upgradeNote.innerHTML = `
            <p>${chrome.i18n.getMessage('upgradeToPro', [results.length - MAX_FREE_RESULTS])}</p>
            <button class="upgrade-btn">
                ${chrome.i18n.getMessage('upgradeNow')}
            </button>
        `;
        resultsContainer.appendChild(upgradeNote);
        
        // Add event listener for the new upgrade button
        const newUpgradeBtn = upgradeNote.querySelector('.upgrade-btn');
        if (newUpgradeBtn) {
            newUpgradeBtn.addEventListener('click', () => {
                document.getElementById('license-modal').style.display = 'block';
            });
        }
    }

    // Clean up URLs with @ prefix when copied or joined
    if (!resultsContainer.hasAttribute('data-listeners-added')) {
        resultsContainer.addEventListener('click', function(e) {
            if (e.target.classList.contains('join')) {
                const linkUrl = e.target.dataset.link;
                // Remove @ prefix if present
                const cleanUrl = linkUrl.startsWith('@') ? linkUrl.substring(1) : linkUrl;
                
                if (isValidWhatsAppLink(cleanUrl)) {
                    chrome.tabs.create({ url: cleanUrl });
                }
            } else if (e.target.classList.contains('copy')) {
                const linkUrl = e.target.dataset.link;
                // Remove @ prefix if present
                const cleanUrl = linkUrl.startsWith('@') ? linkUrl.substring(1) : linkUrl;
                
                if (isValidWhatsAppLink(cleanUrl)) {
                    navigator.clipboard.writeText(cleanUrl)
                        .then(() => {
                            // Change button text temporarily
                            const copyBtn = e.target;
                            const originalText = copyBtn.textContent;
                            copyBtn.textContent = chrome.i18n.getMessage('copied');
                            copyBtn.style.backgroundColor = '#25d366';
                            copyBtn.style.color = 'white';
                            
                            setTimeout(() => {
                                copyBtn.textContent = chrome.i18n.getMessage('copyLink');
                                copyBtn.style.backgroundColor = '';
                                copyBtn.style.color = '';
                            }, 1500);
                        })
                        .catch(err => {
                            console.error('Failed to copy text: ', err);
                        });
                }
            }
        });
        resultsContainer.setAttribute('data-listeners-added', 'true');
    }
}

function joinAllGroups() {
    // Only join valid WhatsApp links
    const validLinks = allResults.filter(result => {
        // Clean URL if it has @ prefix
        const cleanUrl = result.link.startsWith('@') ? result.link.substring(1) : result.link;
        return isValidWhatsAppLink(cleanUrl);
    });
    
    validLinks.forEach(result => {
        // Clean URL if it has @ prefix
        const cleanUrl = result.link.startsWith('@') ? result.link.substring(1) : result.link;
        chrome.tabs.create({ url: cleanUrl, active: false });
    });
    
    if (validLinks.length === 0) {
        alert(chrome.i18n.getMessage('noValidLinks'));
    } else if (validLinks.length < allResults.length) {
        alert(chrome.i18n.getMessage('joinedNLinks', [validLinks.length, allResults.length - validLinks.length]));
    }
}

function exportAllGroups() {
    if (allResults.length === 0) {
        alert(chrome.i18n.getMessage('noResultsExport'));
        return;
    }

    // Filter to only include valid WhatsApp links
    const validResults = allResults.filter(result => {
        // Clean URL if it has @ prefix
        const cleanUrl = result.link.startsWith('@') ? result.link.substring(1) : result.link;
        return isValidWhatsAppLink(cleanUrl);
    });
    
    if (validResults.length === 0) {
        alert(chrome.i18n.getMessage('noValidLinksExport'));
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Group Name,WhatsApp Link\n";

    validResults.forEach(function(result) {
        // Clean URL if it has @ prefix
        const cleanUrl = result.link.startsWith('@') ? result.link.substring(1) : result.link;
        let row = `"${result.name}","${cleanUrl}"`;
        csvContent += row + "\n";
    });

    var encodedUri = encodeURI(csvContent);
    var link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "whatsapp_groups.csv");
    document.body.appendChild(link);
    link.click();
    
    // Notify if some links were filtered out
    if (validResults.length < allResults.length) {
        alert(chrome.i18n.getMessage('exportedNLinks', [validResults.length, allResults.length - validResults.length]));
    }
}

function checkLicenseStatus() {
    chrome.storage.sync.get(['licenseStatus'], function(result) {
        if (chrome.runtime.lastError) {
            console.error('Error checking license status:', chrome.runtime.lastError);
            return;
        }
        
        if (result.licenseStatus && result.licenseStatus.isValid) {
            isProVersion = true;
            updateUIForProVersion();
        }
    });
}

function verifyLicense() {
    const licenseKey = document.getElementById('licenseKey').value.trim();
    const statusDiv = document.getElementById('status');
    
    if (!licenseKey) {
        statusDiv.textContent = chrome.i18n.getMessage('pleaseEnterLicenseKey');
        statusDiv.style.color = 'red';
        return;
    }

    statusDiv.textContent = chrome.i18n.getMessage('verifyingLicense');
    statusDiv.style.color = 'blue';

    chrome.runtime.sendMessage(
        { action: "verifyLicense", licenseKey: licenseKey },
        function(response) {
            if (chrome.runtime.lastError) {
                console.error('Error verifying license:', chrome.runtime.lastError);
                statusDiv.textContent = 'Error verifying license. Please try again.';
                statusDiv.style.color = 'red';
                return;
            }

            if (response.isValid) {
                isProVersion = true;
                const purchase = response.purchaseData;
                statusDiv.innerHTML = `
                    <div style="color: green;">${chrome.i18n.getMessage('licenseVerified')}</div>
                    <div style="margin-top: 10px; font-size: 0.9em;">
                        <p>${chrome.i18n.getMessage('email')}: ${purchase.email}</p>
                        <p>Status: Active</p>
                    </div>
                `;
                updateUIForProVersion();
                setTimeout(() => {
                    document.getElementById('license-modal').style.display = "none";
                }, 2000);
            } else {
                statusDiv.textContent = chrome.i18n.getMessage('invalidLicense', [response.error || 'Verification failed']);
                statusDiv.style.color = 'red';
            }
        }
    );
} 