package io.puth.client;

/**
 * The instance could not run a call, for example because an element was not found, or could not be reached.
 * An assertion that does not hold is an AssertionError instead.
 */
public class PuthException extends RuntimeException {
    private final String code;
    private final String step;

    public PuthException(String message) {
        this(message, null, null, null);
    }

    public PuthException(String message, Throwable cause) {
        this(message, null, null, cause);
    }

    public PuthException(String message, String code, String step, Throwable cause) {
        super(message, cause);
        this.code = code;
        this.step = step;
    }

    /** The code of the instance for what went wrong, if it has one. */
    public String getCode() {
        return code;
    }

    /** The call that failed, as the test wrote it: {@code click("#save")}. */
    public String getStep() {
        return step;
    }
}
