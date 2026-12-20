"""Rebuild and compare in memory. Exit nonzero if an update is required."""
from update import main


if __name__ == "__main__":
    main(check=True)
