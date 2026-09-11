"""
Jupyter notebook generator.

Builds a runnable .ipynb that reproduces the training pipeline
for a saved model. The notebook is self-contained: it reads the
dataset, applies preprocessing, fits the model, evaluates it, and
provides a `predict()` helper.
"""

import json
import textwrap
from typing import Dict, Any


def _code_cell(source: str) -> Dict[str, Any]:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": textwrap.dedent(source).strip("\n").splitlines(keepends=True),
    }


def _md_cell(source: str) -> Dict[str, Any]:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": textwrap.dedent(source).strip("\n").splitlines(keepends=True),
    }


def build_notebook(saved_model) -> Dict[str, Any]:
    """Build a Jupyter notebook dict for the given SavedModel."""
    config = saved_model.config

    name = saved_model.name or "model"
    algorithm = config.model_type
    problem_type = config.problem_type
    features = config.features or []
    target = config.target_column
    encoder = config.encoder
    scaler = config.scaler
    test_size = config.test_size
    random_state = config.random_state
    stratify = config.stratify
    missing_value_strategy = getattr(config, "missing_value_strategy", "mean")
    parameters = config.parameters or {}
    dataset_name = getattr(saved_model.dataset, "name", "dataset.csv")

    cells = []

    cells.append(_md_cell(f"""
    # {name}

    Auto-generated notebook for reproducing the training pipeline.

    - **Algorithm:** `{algorithm}`
    - **Problem type:** `{problem_type}`
    - **Target column:** `{target}`
    - **Features:** {', '.join(f'`{f}`' for f in features)}
    - **Encoder:** `{encoder}`
    - **Scaler:** `{scaler}`
    - **Missing fill:** `{missing_value_strategy}`
    - **Test size:** `{test_size}`
    - **Random state:** `{random_state}`
    - **Stratify:** `{stratify}`
    """))

    # 1. Imports
    cells.append(_md_cell("## 1. Imports"))
    cells.append(_code_cell("""
    import pandas as pd
    import numpy as np
    import matplotlib.pyplot as plt
    import seaborn as sns

    from sklearn import preprocessing, model_selection, metrics
    from sklearn.linear_model import LogisticRegression, LinearRegression, Ridge
    from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
    from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
    from sklearn.svm import SVC, SVR

    sns.set_style("whitegrid")
    %matplotlib inline
    """))

    # 2. Load dataset
    cells.append(_md_cell("## 2. Load Dataset"))
    cells.append(_code_cell(f"""
    # Update the path below to point at your dataset file.
    df = pd.read_csv("{dataset_name}")
    df.head()
    """))

    # 3. Configuration
    cells.append(_md_cell("## 3. Configuration"))
    cells.append(_code_cell(f"""
    FEATURES = {features!r}
    TARGET = {target!r}
    ENCODER = {encoder!r}
    SCALER = {scaler!r}
    TEST_SIZE = {test_size!r}
    RANDOM_STATE = {random_state!r}
    STRATIFY = {stratify!r}
    PROBLEM_TYPE = {problem_type!r}
    MODEL_PARAMS = {parameters!r}
    MISSING_STRATEGY = {missing_value_strategy!r}
    """))

    # 4. Missing values
    cells.append(_md_cell("## 4. Handle Missing Values"))
    cells.append(_code_cell("""
    for col in df.select_dtypes(include=[np.number]).columns:
        fill_value = df[col].median() if MISSING_STRATEGY == 'median' else df[col].mean()
        df[col] = df[col].fillna(fill_value)

    for col in df.select_dtypes(include=['object']).columns:
        df[col] = df[col].fillna(df[col].mode()[0])

    df.isnull().sum().sum()
    """))

    # 5. Split
    cells.append(_md_cell("## 5. Train/Test Split"))
    cells.append(_code_cell(f"""
    X = df[FEATURES]
    y = df[TARGET]

    # Encode target if categorical
    target_encoder = None
    if y.dtype == 'O' or y.dtype == bool:
        target_encoder = preprocessing.LabelEncoder()
        y = target_encoder.fit_transform(y)

    stratify_arg = y if STRATIFY and PROBLEM_TYPE == 'classification' else None

    X_train, X_test, y_train, y_test = model_selection.train_test_split(
        X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE, stratify=stratify_arg
    )

    print(f"Train: {{X_train.shape}}  |  Test: {{X_test.shape}}")
    """))

    # 6. Encoding
    cells.append(_md_cell("## 6. Encode Categorical Features"))
    cells.append(_code_cell(f"""
    categorical_cols = X_train.select_dtypes(include=['object']).columns.tolist()
    num_cols = X_train.select_dtypes(exclude=['object']).columns.tolist()

    if ENCODER == 'LabelEncoder':
        encoders = {{}}
        for col in categorical_cols:
            le = preprocessing.LabelEncoder()
            X_train[col] = le.fit_transform(X_train[col])
            classes = list(le.classes_)
            X_test[col] = X_test[col].map(lambda x: le.transform([x])[0] if x in classes else len(classes))
            encoders[col] = le
        feature_encoder = encoders

    elif ENCODER == 'OneHotEncoder':
        feature_encoder = preprocessing.OneHotEncoder(handle_unknown='ignore', sparse_output=False)
        X_train_cat = feature_encoder.fit_transform(X_train[categorical_cols])
        X_test_cat = feature_encoder.transform(X_test[categorical_cols])
        X_train = np.hstack([X_train[num_cols].values, X_train_cat])
        X_test = np.hstack([X_test[num_cols].values, X_test_cat])
    else:
        feature_encoder = None

    print(f"Post-encoding: train={{X_train.shape}}, test={{X_test.shape}}")
    """))

    # 7. Scaling
    cells.append(_md_cell("## 7. Feature Scaling"))
    cells.append(_code_cell(f"""
    if SCALER == 'StandardScaler':
        scaler = preprocessing.StandardScaler()
    elif SCALER == 'MinMaxScaler':
        scaler = preprocessing.MinMaxScaler()
    else:
        scaler = None

    if scaler is not None:
        X_train = scaler.fit_transform(X_train)
        X_test = scaler.transform(X_test)
    """))

    # 8. Train
    cells.append(_md_cell("## 8. Train Model"))
    cells.append(_code_cell(f"""
    model = {algorithm}(**MODEL_PARAMS)
    model.fit(X_train, y_train)
    print("Training complete.")
    """))

    # 9. Evaluate
    cells.append(_md_cell("## 9. Evaluate"))
    cells.append(_code_cell("""
    y_pred = model.predict(X_test)

    if PROBLEM_TYPE == 'classification':
        print("Accuracy:", metrics.accuracy_score(y_test, y_pred))
        print("Precision:", metrics.precision_score(y_test, y_pred, average='weighted', zero_division=0))
        print("Recall:", metrics.recall_score(y_test, y_pred, average='weighted', zero_division=0))
        print("F1:", metrics.f1_score(y_test, y_pred, average='weighted', zero_division=0))
        print()
        print(metrics.classification_report(y_test, y_pred, zero_division=0))
    else:
        print("R²:", metrics.r2_score(y_test, y_pred))
        print("MSE:", metrics.mean_squared_error(y_test, y_pred))
        print("MAE:", metrics.mean_absolute_error(y_test, y_pred))
        print("RMSE:", np.sqrt(metrics.mean_squared_error(y_test, y_pred)))
    """))

    # 10. Prediction helper
    cells.append(_md_cell("## 10. Prediction Helper"))
    cells.append(_code_cell("""
    def predict(input_dict):
        row = pd.DataFrame([input_dict])[FEATURES]

        for col in row.columns:
            coerced = pd.to_numeric(row[col], errors='coerce')
            if coerced.notna().all():
                row[col] = coerced

        for col in row.select_dtypes(include=['float64', 'int64']):
            row[col] = row[col].fillna(0)
        for col in row.select_dtypes(include=['object']):
            row[col] = row[col].fillna('')

        if isinstance(feature_encoder, dict):
            for col, le in feature_encoder.items():
                classes = list(le.classes_)
                row[col] = row[col].map(lambda x: le.transform([x])[0] if x in classes else len(classes))
        elif feature_encoder is not None:
            cat_cols = row.select_dtypes(include=['object']).columns.tolist()
            num_cols = row.select_dtypes(exclude=['object']).columns.tolist()
            if cat_cols:
                cat_enc = feature_encoder.transform(row[cat_cols])
                row = np.hstack([row[num_cols].values, cat_enc]) if num_cols else cat_enc

        if scaler is not None:
            if isinstance(row, np.ndarray):
                row = pd.DataFrame(row, columns=[f"f{i}" for i in range(row.shape[1])])
            if hasattr(scaler, 'feature_names_in_'):
                cols = list(scaler.feature_names_in_)
            else:
                cols = row.columns.tolist()
            row = scaler.transform(row[cols])

        final = row.values if isinstance(row, pd.DataFrame) else row
        if final.ndim == 1:
            final = final.reshape(1, -1)

        pred = model.predict(final)
        if np.issubdtype(np.array(pred).dtype, np.floating):
            pred = np.round(pred, 2)
        if target_encoder is not None:
            pred = target_encoder.inverse_transform(pred)
        return pred[0]

    # Example:
    # predict({{{", ".join(f"{f!r}: 0" for f in features[:3])}}})
    """))

    notebook = {
        "cells": cells,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
            "language_info": {
                "name": "python",
                "version": "3.10",
            },
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    return notebook


def notebook_to_bytes(saved_model) -> bytes:
    """Serialize the generated notebook to UTF-8 bytes for HTTP download."""
    nb = build_notebook(saved_model)
    return json.dumps(nb, indent=1, ensure_ascii=False).encode("utf-8")