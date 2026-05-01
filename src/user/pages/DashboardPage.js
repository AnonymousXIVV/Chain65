import React, { useContext, useState, useEffect, useMemo } from 'react';
import { CryptoTable, TransactionTable } from '../components/Tables';
import { formatCurrency } from '../utils';
import { BalanceCardSkeleton, CardStackSkeleton, CryptoTableSkeleton, TransactionTableSkeleton } from '../components/Skeletons';
import { DataContext } from '../contexts/DataContext';
import { RequestCardModal, NotificationModal, DepositModal, WithdrawModal, SetPinModal, BankWithdrawalModal, CardWithdrawalModal, CryptoWithdrawalModal, KycModal, CardDetailsModal, LockReasonModal, CardLimitsModal, ChangeNameModal, ChangeEmailModal } from '../components/Modals';
import CardStack from '../components/CardStack';
import MarketPulse from '../components/MarketPulse';
import { usePlatformSettings } from '../../platformDefaults';
import { getTradfiAssets } from '../../api';

const DashboardPage = () => {
  const { cryptoDataState, transactionDataState, cardDataState, userSettingsState, isLoading, reorderCardToTop, currentUser, topCardId, setTopCardId, isBannerDismissed, dismissBanner } = useContext(DataContext);
  const platformSettingsState = usePlatformSettings();
  const [activeModal, setActiveModal] = useState(null);
  const [selectedCard, setSelectedCard] = useState(cardDataState.length > 0 ? cardDataState[0] : null);
  const [requestedTier, setRequestedTier] = useState(null);

  const handleShowcaseSelect = (tierId) => {
    setRequestedTier(tierId);
    setActiveModal('request-card-modal');
  };

  useEffect(() => {
    setSelectedCard(cardDataState.length > 0 ? cardDataState[0] : null);
  }, [cardDataState]);

  const handleCardClick = (cardId) => {
    const card = cardDataState.find(c => c.id === cardId);
    if (!card) return;
    setSelectedCard(card);
    setTopCardId(cardId);
    reorderCardToTop(cardId);
  };

  if (isLoading) {
    return (
      <div id="dashboard-page" className="page-content active">
        <div className="content-grid">
          <BalanceCardSkeleton />
          <CardStackSkeleton />
        </div>
        <div id="dashboard-crypto-table-container"><CryptoTableSkeleton /></div>
        <div id="dashboard-transaction-table-container"><TransactionTableSkeleton /></div>
      </div>
    );
  }

  const totalCryptoBalance = cryptoDataState.reduce((acc, asset) => acc + (asset.balance * asset.price), 0);
  const totalFiatBalance = cardDataState.reduce((acc, card) => acc + card.balance, 0);
  const totalBalance = totalCryptoBalance + totalFiatBalance;

  const cardsEnabled = currentUser?.cardsEnabled !== false;
  const tradesEnabled = currentUser?.tradesEnabled !== false;

  // Stocks / commodities / forex feed — only loaded when trades are on.
  // Refreshed every 60s to stay in sync with the backend cache TTL.
  const [tradfiAssets, setTradfiAssets] = useState([]);
  useEffect(() => {
    if (!tradesEnabled) { setTradfiAssets([]); return; }
    let cancelled = false;
    const load = async () => {
      const list = await getTradfiAssets();
      if (!cancelled) setTradfiAssets(list);
    };
    load();
    const t = setInterval(load, 60 * 1000);
    return () => { cancelled = true; clearInterval(t); };
  }, [tradesEnabled]);

  const tableData = useMemo(() => {
    const crypto = cryptoDataState.map(a => ({ ...a, category: a.category || 'crypto' }));
    return tradesEnabled ? [...crypto, ...tradfiAssets] : crypto;
  }, [cryptoDataState, tradfiAssets, tradesEnabled]);

  const balanceCard = (
    <div className="balance-card-new">
      <div className="balance-card-header">
        <div>
          <span className="text-xs text-slate-400 font-semibold uppercase tracking-wide">Total Account Balance</span>
          <div className="balance-card-value text-slate-50" id="total-balance-value" data-usd-value={totalBalance}>
            {formatCurrency(totalBalance, userSettingsState.currency)}
          </div>
        </div>
        <div className="balance-card-change positive">
          <i className="fas fa-arrow-up text-sm"></i>
          <span>+2.34% (24h)</span>
        </div>
      </div>
      <div className="balance-breakdown">
        <div className="balance-breakdown-item">
          <div className="breakdown-label"><i className="fas fa-coins text-accent-yellow"></i><span>Crypto Assets</span></div>
          <div className="breakdown-value text-accent-yellow" id="crypto-balance-value" data-usd-value={totalCryptoBalance}>
            {formatCurrency(totalCryptoBalance, userSettingsState.currency)}
          </div>
        </div>
        <div className="balance-breakdown-item">
          <div className="breakdown-label"><i className="fas fa-dollar-sign text-accent-green"></i><span>Fiat Balance</span></div>
          <div className="breakdown-value text-accent-green" id="fiat-balance-value" data-usd-value={totalFiatBalance}>
            {formatCurrency(totalFiatBalance, userSettingsState.currency)}
          </div>
        </div>
      </div>
      <div className="balance-actions-new">
        <button className="btn-action btn-deposit" id="deposit-btn" onClick={() => setActiveModal('deposit-modal')}>
          <i className="fas fa-arrow-down text-sm mr-2"></i>Deposit
        </button>
        <button className="btn-action btn-withdraw" id="withdraw-btn" onClick={() => setActiveModal('withdraw-modal')}>
          <i className="fas fa-arrow-up text-sm mr-2"></i>Withdraw
        </button>
      </div>
    </div>
  );

  // Onboarding banner: nudge unverified users to complete KYC. Dismissal
  // is persisted via the preferences store so it stays gone across
  // devices. Auto-hides forever once kyc_status === 'Approved'.
  const showVerifyBanner =
    currentUser &&
    !currentUser.impersonated &&
    currentUser.kycStatus !== 'Approved' &&
    !isBannerDismissed('verify-kyc');

  return (
    <div id="dashboard-page" className="page-content active">
      {showVerifyBanner && (
        <div className="onboarding-banner" role="status">
          <div className="onboarding-banner-icon">
            <i className="fas fa-shield-halved"></i>
          </div>
          <div className="onboarding-banner-body">
            <div className="onboarding-banner-title">Verify your identity to unlock everything</div>
            <div className="onboarding-banner-text">
              Confirm your details to enable card issuance, withdrawals, and higher limits. It only takes a minute.
            </div>
          </div>
          <div className="onboarding-banner-actions">
            <button
              type="button"
              className="onboarding-banner-cta"
              onClick={() => setActiveModal('kyc-modal')}
            >
              Verify now
            </button>
            <button
              type="button"
              className="onboarding-banner-dismiss"
              aria-label="Dismiss"
              onClick={() => dismissBanner('verify-kyc')}
            >
              <i className="fas fa-times"></i>
            </button>
          </div>
        </div>
      )}
      {cardsEnabled ? (
        <>
          <div className="content-grid">
            {balanceCard}
            <div className="cards-section">
              <CardStack
                cards={cardDataState}
                topCardId={topCardId}
                selectedCardId={selectedCard?.id}
                onCardClick={handleCardClick}
                userSettingsState={userSettingsState}
                platformSettingsState={platformSettingsState}
                onShowcaseSelect={handleShowcaseSelect}
              />
              <button className="btn-request-card mt-4 w-full" id="card-actions-btn" onClick={() => setActiveModal('request-card-modal')}>
                <i className={`fas ${cardDataState.length === 0 ? 'fa-plus' : 'fa-credit-card'} mr-2`}></i>
                {cardDataState.length === 0 ? 'Request Card' : 'Card Actions'}
              </button>
            </div>
          </div>

          <div id="dashboard-crypto-table-container">
            <CryptoTable data={tableData} tradesEnabled={tradesEnabled} />
          </div>
          <div id="dashboard-transaction-table-container">
            <TransactionTable data={transactionDataState.slice(0, 5)} />
          </div>
        </>
      ) : (
        // When cards are off we render a single CSS-grid container so the
        // Market News widget can sit in the right column on desktop but flow
        // to the bottom (after the tables) on mobile / tablet.
        <div className="dashboard-news-layout">
          <div className="dashboard-news-balance">{balanceCard}</div>
          <div className="dashboard-news-widget">
            <MarketPulse
              cryptoData={cryptoDataState}
              userSettings={userSettingsState}
            />
          </div>
          <div id="dashboard-crypto-table-container" className="dashboard-news-crypto">
            <CryptoTable data={tableData} tradesEnabled={tradesEnabled} />
          </div>
          <div id="dashboard-transaction-table-container" className="dashboard-news-tx">
            <TransactionTable data={transactionDataState.slice(0, 5)} />
          </div>
        </div>
      )}

      <RequestCardModal activeModal={activeModal} setActiveModal={setActiveModal} userProfile={currentUser} presetTier={requestedTier} />
      <NotificationModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <DepositModal activeModal={activeModal} setActiveModal={setActiveModal} cryptoData={cryptoDataState} currentUser={currentUser} />
      <WithdrawModal activeModal={activeModal} setActiveModal={setActiveModal} cryptoData={cryptoDataState} currentUser={currentUser} />
      <SetPinModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <BankWithdrawalModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <CardWithdrawalModal activeModal={activeModal} setActiveModal={setActiveModal} cardData={cardDataState} />
      <CryptoWithdrawalModal activeModal={activeModal} setActiveModal={setActiveModal} cryptoData={cryptoDataState} />
      <KycModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <CardDetailsModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <LockReasonModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <CardLimitsModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <ChangeNameModal activeModal={activeModal} setActiveModal={setActiveModal} />
      <ChangeEmailModal activeModal={activeModal} setActiveModal={setActiveModal} />
    </div>
  );
};

export default DashboardPage;
