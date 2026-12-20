"""Pump.fun paper-trading bot: Scout → Check → Tape → Brain → Risk → Route → Exit.

Paper only: Route never signs or sends a transaction. It prices each fill from the pump.fun bonding curve
(or a Jupiter quote after graduation) and books it in a simulated balance. No wallet, key or API key is used.
"""
