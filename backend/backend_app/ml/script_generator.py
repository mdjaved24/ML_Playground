"""
Standalone Python script generator.

Given a SavedModel's config, produces a self-contained `.py` file that
reconstructs the trained pipeline and makes predictions on new data.

The generated script assumes the four joblib artifacts (model, encoder,
scaler, target_encoder) are placed next to it in the same directory.
"""

from typing import Dict, Any


def _render_feature_list(features):
    """Render a Python list literal for the feature names."""
    return "[" + ", ".join(repr(f) for f in features) + "]"


def _render_params(params: Dict[str, Any]) -> str:
    """Render the model params dict as a formatted Python literal."""
    if not params:
        return "{}"
    lines = ["{"]
    for k, v in params.items():
        lines.append(f"    {k!r}: {v!r},")
    lines.append("}")
    return "\n".join(lines)


def build_script(saved_model) -> str:
    """
    Build a standalone Python script for the given SavedModel.

    Args:
        saved_model: A SavedModel instance with a related ModelConfig.

    Returns:
        str: Full source of the generated Python file.
    """
    config = saved_model.config

    model_name = saved_model.name or "model"
    algorithm = config.model_type
    problem_type = config.problem_type
    features = config.features or []
    target_column = config.target_column
    encoder_name = config.encoder
    scaler_name = config.scaler
    test_size = config.test_size
    random_state = config.random_state
    stratify = config.stratify
    missing_value_strategy = getattr(config, "missing_value_strategy", "mean") or "mean"
    parameters = config.parameters or {}
    feature_types = config.feature_types or {}
    categorical_values = config.categorical_values or {}

    script = f'''"""
Auto-generated standalone inference script for model: {model_name}

Algorithm:        {algorithm}
Problem type:     {problem_type}
Target column:    {target_column}
Encoder:          {encoder_name}
Scaler:           {scaler_name}
Missing fill:     {missing_value_strategy}
Test size:        {test_size}
Random state:     {random_state}
Stratify:         {stratify}

Usage:
    Place the joblib artifacts (model.joblib, encoder.joblib,
    scaler.joblib, target_encoder.joblib) in the same directory as
    this script, then run:

        python predict.py

    Or import and call:

        from predict import predict
        result = predict({{"feature1": value1, "feature2": value2, ...}})
"""

import os
import numpy as np
import pandas as pd
import joblib


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

MODEL_FILE          = "model.joblib"
ENCODER_FILE        = "encoder.joblib"
SCALER_FILE         = "scaler.joblib"
TARGET_ENCODER_FILE = "target_encoder.joblib"

FEATURES = {_render_feature_list(features)}
TARGET_COLUMN = {target_column!r}
PROBLEM_TYPE = {problem_type!r}

FEATURE_TYPES = {feature_types!r}
CATEGORICAL_VALUES = {categorical_values!r}
MODEL_PARAMETERS = {_render_params(parameters)}


# ---------------------------------------------------------------------------
# Artifact loading
# ---------------------------------------------------------------------------

def _load_optional(path):
    """Load a joblib file if it exists, otherwise return None."""
    if path and os.path.exists(path):
        return joblib.load(path)
    return None


model = joblib.load(MODEL_FILE)
encoder = _load_optional(ENCODER_FILE)
scaler = _load_optional(SCALER_FILE)
target_encoder = _load_optional(TARGET_ENCODER_FILE)


# ---------------------------------------------------------------------------
# Preprocessing (mirrors the training-time pipeline)
# ---------------------------------------------------------------------------

def _coerce_numeric(df):
    for col in df.columns:
        coerced = pd.to_numeric(df[col], errors="coerce")
        if coerced.notna().all():
            df[col] = coerced
    return df


def _handle_missing(df):
    for col in df.select_dtypes(include=["float64", "float32", "int64", "int32"]):
        df[col] = df[col].fillna(0)
    for col in df.select_dtypes(include=["object"]):
        df[col] = df[col].fillna("")
    return df


def _encode_categoricals(df):
    if encoder is None:
        return df

    if isinstance(encoder, dict):
        for col in df.select_dtypes(include=["object"]):
            if col in encoder:
                le = encoder[col]
                classes = list(le.classes_)
                df[col] = df[col].map(
                    lambda x: le.transform([x])[0] if x in classes else len(classes)
                )
        return df

    cat_cols = df.select_dtypes(include=["object"]).columns.tolist()
    num_cols = df.select_dtypes(exclude=["object"]).columns.tolist()

    if cat_cols:
        cat_encoded = encoder.transform(df[cat_cols])
        if num_cols:
            return np.hstack([df[num_cols].values, cat_encoded])
        return cat_encoded

    return df.values


def _scale(df_or_array):
    if scaler is None:
        return df_or_array

    if isinstance(df_or_array, np.ndarray):
        df_or_array = pd.DataFrame(
            df_or_array,
            columns=[f"f{{i}}" for i in range(df_or_array.shape[1])],
        )

    if hasattr(scaler, "feature_names_in_"):
        numeric_cols = list(scaler.feature_names_in_)
    else:
        numeric_cols = df_or_array.columns.tolist()

    scaled = scaler.transform(df_or_array[numeric_cols])
    return pd.DataFrame(scaled, columns=numeric_cols)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def predict(input_dict):
    """
    Make a prediction on a single sample.

    Args:
        input_dict: A dict mapping feature names to values.

    Returns:
        The model's prediction. For classification, the original class label
        is returned if a target encoder was used at training time.
    """
    missing = [f for f in FEATURES if f not in input_dict]
    if missing:
        raise ValueError(f"Missing required features: {{', '.join(missing)}}")

    row = pd.DataFrame([[input_dict[f] for f in FEATURES]], columns=FEATURES)

    row = _coerce_numeric(row)
    row = _handle_missing(row)
    row = _encode_categoricals(row)
    row = _scale(row)

    final = row.values if isinstance(row, pd.DataFrame) else row
    if final.ndim == 1:
        final = final.reshape(1, -1)

    prediction = model.predict(final)

    if np.issubdtype(np.array(prediction).dtype, np.floating):
        prediction = np.round(prediction, 2)

    if target_encoder is not None:
        prediction = target_encoder.inverse_transform(prediction)

    if isinstance(prediction, (list, np.ndarray)):
        return prediction[0]
    return prediction


if __name__ == "__main__":
    sample = {{f: 0 for f in FEATURES}}
    try:
        result = predict(sample)
        print("Sample prediction:", result)
    except Exception as e:
        print("Could not run sample prediction:", e)
        print("Provide a real input dict to `predict()` to test.")
'''

    return script